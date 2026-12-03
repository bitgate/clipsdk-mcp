import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { CallToolResult, ServerNotification, ServerRequest } from "@modelcontextprotocol/sdk/types.js";
import * as z from "zod";
import { MAX_CLIPS, type ClipEditRequest, type ClipsRequest } from "./api.js";
import type { ToolContext } from "./context.js";
import { safeName, type JobRunner } from "./jobs.js";
import { log } from "./log.js";
import { LINK_SITES, StillUploading, type Media } from "./media.js";
import { errorResult, textResult, ToolError, uploadingResult } from "./results.js";

export interface Services {
  media: Media;
  jobs: JobRunner;
}

export interface ToolSettings {
  outputDir: string;
  waitSeconds: number;
}

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>;
type Work = (ctx: ToolContext, services: Services) => Promise<CallToolResult>;

const DEFAULT_MIN_S = 20;
const DEFAULT_MAX_S = 60;
const MAX_CLIP_S = 180;
const MIN_WINDOW_S = 5;
const MIN_TRIM_S = 3;
const MAX_CLIP_EDITS = 20;
const DAILY_CLIP_EDITS = 100;
const LANGUAGE = /^[a-zA-Z]{2}([-_][a-zA-Z0-9]{2,8})?$/;
const JOB_ID = /^job_[a-z0-9]{20}$/;
const COLOR = /^(#?[0-9a-fA-F]{3}|#?[0-9a-fA-F]{6}|[a-zA-Z]+)$/;
const ASPECTS = ["9:16", "1:1", "4:5", "16:9"] as const;
const REFRAMES = ["auto", "center", "none"] as const;
const PRESETS = ["bold", "karaoke", "minimal", "punch", "boxed", "neon", "clean", "flash"] as const;
const HOOKS = ["off", "classic", "outline", "sticky", "banner", "pill"] as const;

const jobIdInput = z.string().regex(JOB_ID, "job ids look like job_ followed by 20 lowercase letters and digits");
const rankInput = z.number().int().min(1).max(999);
const onClip = z.number().min(0);
const saveOption = z.boolean().optional().describe("Download the clips into the output folder (default true). false returns only their links, which work for 7 days without a key.");

// What create_clips and more_clips take besides the video
const clipOptions = {
  clips: z.number().int().min(1).max(MAX_CLIPS).optional().describe(`How many clips, 1-${MAX_CLIPS}, default 5. Fewer come back when the video has fewer good moments.`),
  min_seconds: z.number().int().min(10).max(MAX_CLIP_S).optional().describe(`Shortest clip in seconds, 10-${MAX_CLIP_S}, default ${DEFAULT_MIN_S}.`),
  max_seconds: z.number().int().min(10).max(MAX_CLIP_S).optional().describe(`Longest clip in seconds, 10-${MAX_CLIP_S}, default ${DEFAULT_MAX_S}; at least min_seconds + ${MIN_WINDOW_S}.`),
  aspect: z.enum(ASPECTS).optional().describe("9:16 (default, 1080x1920 for TikTok, Reels and Shorts), 1:1 (1080x1080), 4:5 (1080x1350) or 16:9 (1920x1080)."),
  reframe: z.enum(REFRAMES).optional().describe("auto (default) follows the speaker, center crops the middle, none shows the whole frame over a blurred copy."),
  captions: z
    .enum([...PRESETS, "none"])
    .optional()
    .describe("Burned-in caption style: bold (default), karaoke, minimal, punch, boxed, neon, clean or flash, or none. srt and vtt files come back either way."),
  hook: z.enum(HOOKS).optional().describe("Each clip's title burned in over its opening seconds, in one of these looks, or off."),
  bleep: z.boolean().optional().describe("true bleeps swear words in the audio and stars them out in the captions. Default false."),
  language: z.string().regex(LANGUAGE, "use an ISO 639-1 code like en or es").optional().describe("Spoken language as an ISO 639-1 code like en; detected when left out."),
  prompt: z.string().min(1).max(500).optional().describe('What to look for, up to 500 characters, e.g. "moments about pricing".'),
  webhook_url: z.string().max(4096).optional().describe("https URL that gets a POST with the finished job, signed with the Clipsdk-Signature header."),
  save: saveOption,
};

type ClipArgs = { [K in keyof typeof clipOptions]?: z.output<(typeof clipOptions)[K]> };

const editFields = {
  trim: z
    .object({ start_s: onClip, end_s: onClip })
    .optional()
    .describe(`Keep only this stretch, in seconds from the clip's original start, at least ${MIN_TRIM_S} s long. A later trim can bring back what an earlier one cut.`),
  aspect: z.enum(ASPECTS).optional().describe("New shape: 9:16 (vertical), 1:1, 4:5 or 16:9."),
  reframe: z.enum(REFRAMES).optional().describe("auto follows the speaker, center crops the middle, none shows the whole frame over a blurred copy."),
  captions: z
    .enum([...PRESETS, "none"])
    .optional()
    .describe("New caption look, or none to take the captions off."),
  keyword_color: z.string().max(32).regex(COLOR, "use #RRGGBB, #RGB or a color name").nullable().optional().describe("Color of the captions' key words, like #FACC15, or null for none."),
  pop_in: z.boolean().optional().describe("Each caption word pops in as it's spoken."),
  hook: z.enum(HOOKS).optional().describe("The title burned in over the clip's opening seconds: one of these looks, or off to take it off."),
  hook_text: z.string().min(1).max(100).optional().describe("The title's words; adds a classic title when the clip has none."),
  bleep: z.boolean().optional().describe("true bleeps swear words and stars them out in the captions, false brings them back."),
  words: z
    .array(z.object({ text: z.string().min(1), start_s: onClip, end_s: onClip }))
    .min(1)
    .optional()
    .describe("All of the clip's caption words with their times, as get_clip_words gives them with the text fixed."),
};

type EditArgs = { [K in keyof typeof editFields]?: z.output<(typeof editFields)[K]> };

export function registerTools(server: McpServer, services: () => Services, settings: ToolSettings): void {
  const tool = (name: string, extra: Extra, work: Work) => guard(name, extra, services, work);
  const saved = `Saves each clip as an mp4 with a jpg poster (srt and vtt in captions/) in a new folder under ${settings.outputDir}, best first, and returns their paths with title, score (0-100: 80+ post as is, under 50 weak), start/end in the source and a ready-to-post caption.`;
  const slow = `If it's still running after ${settings.waitSeconds} s you get a job_id: call get_job to keep waiting.`;
  const ranked = "rank is the clip's rank from create_clips or get_job, 1 for the best.";

  server.registerTool(
    "create_clips",
    {
      title: "Create clips",
      description: [
        "Cut a long talking video (podcast, interview, webinar, talk, stream VOD) into its best short clips, in the cloud: ClipSDK transcribes it, picks the moments that stand on their own, reframes to the speaker, burns in captions and renders MP4s. Use it instead of cutting clips with local ffmpeg or whisper.",
        `The video is a local path (uploaded automatically, up to 5 GB), a link to one video on ${LINK_SITES}, or a direct http(s) link to the file: MP4, MOV, WebM or MKV with speech, up to 48 h; past 3 h, the clips come from the first 3 h. Vimeo, Instagram and other page links don't work.`,
        "Costs $0.03 per source minute ($0.02 past 2,000 minutes in a month), or $0.03 per minute of delivered clips when that's more; sources above 1080p, above 60 fps or at a high bitrate cost at least $0.08 per clip minute. Billed per second; a failed job costs nothing.",
        `Takes minutes: rendering runs about 2x the clip length at 1080p30, four clips at a time, plus the analysis. ${saved} ${slow}`,
        "Per account: 3 jobs at once, 200 a day.",
      ].join(" "),
      inputSchema: {
        video: z.string().min(1).describe("The long video: a local file path, a link to one video on a site ClipSDK fetches (YouTube, TikTok, Twitch and more), a direct http(s) link to the file, or a video_url from upload_file."),
        ...clipOptions,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ video, save, ...args }, extra) =>
      tool("create_clips", extra, async (ctx, { media, jobs }) => {
        const request = requestOf(args);

        // We check everything above first, so a request that can't work never uploads a big file
        const videoUrl = await media.toUrl(video, ctx);
        return jobs.start({ ...request, video_url: videoUrl }, stemOf(video), save ?? true, ctx);
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get job",
      description: `Wait for a clips job that create_clips or more_clips returned as still running, then save its clips just like they would have. Waits up to ${settings.waitSeconds} s per call; if it's still running, call it again. With rank, it waits for that clip's edit from edit_clip instead and saves just that clip. Also works for a job created through the API with any key of the same account, and explains why a job failed.`,
      inputSchema: {
        job_id: jobIdInput.describe("The job_id create_clips, more_clips or edit_clip returned."),
        rank: rankInput.optional().describe("Wait for the edit edit_clip started on the clip with this rank, and save just that clip."),
        save: saveOption,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ job_id, rank, save }, extra) =>
      tool("get_job", extra, (ctx, { jobs }) => (rank === undefined ? jobs.resume(job_id, save ?? true, ctx) : jobs.resumeEdit(job_id, rank, save ?? true, ctx))),
  );

  server.registerTool(
    "upload_file",
    {
      title: "Upload file",
      description:
        "Upload a local video (MP4, MOV, WebM or MKV, up to 5 GB) to ClipSDK and get a video_url for create_clips that works for 7 days. create_clips uploads local paths itself, so only use this to reuse one big file across several calls or to hand the video_url to other code. Uploads count toward 20 GB per account per day.",
      inputSchema: {
        path: z.string().min(1).describe("Local video file path, absolute or relative to the project."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ path: input }, extra) =>
      tool("upload_file", extra, async (ctx, { media }) => {
        const file = await media.localFile(input);
        const ticket = await media.upload(file, ctx);
        return textResult(`Uploaded ${file.path}. Pass this video_url to create_clips; ClipSDK keeps it 7 days: ${ticket.video_url}`, {
          path: file.path,
          bytes: file.size,
          video_url: ticket.video_url,
        });
      }),
  );

  server.registerTool(
    "more_clips",
    {
      title: "More clips",
      description: [
        "Make more clips from the video of an earlier clips job of this account, skipping the moments that job already clipped. Use it when the user wants more or different clips from the same video; nothing gets uploaded again.",
        "job_id is the earlier job, which has finished and is under 7 days old. It's a new job with create_clips' options and price: pass the same aspect, captions and hook to match the first clips, anything left out takes its default.",
        `${saved} ${slow}`,
      ].join(" "),
      inputSchema: {
        job_id: jobIdInput.describe("The earlier clips job whose video to clip again."),
        ...clipOptions,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ job_id, save, ...args }, extra) =>
      tool("more_clips", extra, (ctx, { jobs }) => jobs.start({ ...requestOf(args), from_job: job_id }, jobs.stemFor(job_id), save ?? true, ctx)),
  );

  server.registerTool(
    "get_clip_words",
    {
      title: "Get clip words",
      description: `Get one clip's spoken words with their times, to pick a trim or fix its caption words before edit_clip. Times are seconds from the clip's original start, and segment_s is its full untrimmed length. ${ranked}`,
      inputSchema: {
        job_id: jobIdInput.describe("The clip's job."),
        rank: rankInput.describe("The clip's rank in its job, 1 for the best."),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ job_id, rank }, extra) => tool("get_clip_words", extra, (ctx, { jobs }) => jobs.words(job_id, rank, ctx)),
  );

  server.registerTool(
    "edit_clip",
    {
      title: "Edit clip",
      description: [
        "Change one clip of a finished clips job and render it again: trim it, change its shape or reframing, its caption look, key word color or pop-in, its burned-in title (hook), bleep swear words, or fix its caption words. Only the fields you pass change.",
        `${ranked} trim and words take seconds from the clip's original start; get_clip_words gives the words and the clip's full length.`,
        `Rendering takes about 2x the clip's length. Waits up to ${settings.waitSeconds} s, then saves the new version in a new folder under ${settings.outputDir}. If it's still rendering, call get_job with job_id and rank to keep waiting; calling edit_clip again would start another edit.`,
        `One edit per clip at a time, up to ${MAX_CLIP_EDITS} per clip and ${DAILY_CLIP_EDITS} a day per account, until an hour before the job's files expire 7 days after it started.`,
      ].join(" "),
      inputSchema: {
        job_id: jobIdInput.describe("The clip's job, which has succeeded."),
        rank: rankInput.describe("The clip's rank in its job, 1 for the best."),
        ...editFields,
        save: z.boolean().optional().describe("Download the new version into the output folder (default true). false returns only its links, which work for 7 days without a key."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ job_id, rank, save, ...fields }, extra) =>
      tool("edit_clip", extra, (ctx, { jobs }) => {
        const edit = editOf(fields);
        if (Object.keys(edit).length === 0) throw new ToolError(`Pass at least one change: ${Object.keys(editFields).join(", ")}.`);
        return jobs.edit(job_id, rank, edit, save ?? true, ctx);
      }),
  );
}

async function guard(name: string, extra: Extra, services: () => Services, work: Work): Promise<CallToolResult> {
  const ctx: ToolContext = { signal: extra.signal, startedAt: Date.now(), progress: progressReporter(extra) };
  try {
    return await work(ctx, services());
  } catch (error) {
    if (error instanceof StillUploading) return uploadingResult(error.file, error.sent, error.size, `call ${name} again with the same arguments`, ctx);
    return errorResult(error);
  }
}

function progressReporter(extra: Extra): (message: string) => void {
  const progressToken = extra._meta?.progressToken;
  if (progressToken === undefined) return () => {};

  let progress = 0;
  return (message) => {
    progress += 1;
    extra
      .sendNotification({ method: "notifications/progress", params: { progressToken, progress, message } })
      .catch((error: unknown) => log("progress notification failed", error));
  };
}

// The options as the API's fields, checked before anything is uploaded or started
function requestOf(args: ClipArgs): Omit<ClipsRequest, "video_url" | "from_job"> {
  const minS = args.min_seconds ?? DEFAULT_MIN_S;
  const maxS = args.max_seconds ?? DEFAULT_MAX_S;
  if (minS + MIN_WINDOW_S > MAX_CLIP_S) throw new ToolError(`min_seconds can be at most ${MAX_CLIP_S - MIN_WINDOW_S}, since max_seconds (up to ${MAX_CLIP_S}) must be at least min_seconds + ${MIN_WINDOW_S}.`);
  if (maxS < minS + MIN_WINDOW_S) {
    throw new ToolError(`max_seconds must be at least min_seconds + ${MIN_WINDOW_S}: pass max_seconds ${minS + MIN_WINDOW_S} or more${args.max_seconds === undefined ? ` (it defaults to ${DEFAULT_MAX_S})` : ""}.`);
  }
  if (args.webhook_url !== undefined) checkWebhook(args.webhook_url);

  return compact({
    clips: args.clips,
    min_seconds: args.min_seconds,
    max_seconds: args.max_seconds,
    aspect: args.aspect,
    reframe: args.reframe,
    captions: args.captions === "none" ? (false as const) : args.captions,
    hook: args.hook === undefined ? undefined : args.hook === "off" ? (false as const) : { template: args.hook },
    bleep: args.bleep,
    language: args.language,
    prompt: args.prompt,
    webhook_url: args.webhook_url,
  });
}

// The flat fields as the API's edit body: off and none win over the fields that style them
function editOf({ captions, keyword_color, pop_in, hook, hook_text, ...fields }: EditArgs): ClipEditRequest {
  const style = compact({ keyword_color, pop_in });
  const styled = Object.keys(style).length > 0;
  const captionsBody = captions === "none" ? (false as const) : styled ? { ...style, ...(captions && { preset: captions }) } : captions;
  const hookBody = hook === "off" ? (false as const) : hook || hook_text ? compact({ template: hook, text: hook_text }) : undefined;
  return compact({ ...fields, captions: captionsBody, hook: hookBody });
}

// clipsdk only calls an https URL on its default port, without a user name or password in it
function checkWebhook(value: string): void {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url?.protocol !== "https:") throw new ToolError(`webhook_url must be an https URL, got "${value}".`);
  if (url.port || url.username || url.password) throw new ToolError("webhook_url must use https's default port and have no user:pass@ in it.");
}

function compact<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

function stemOf(input: string): string {
  const value = input.trim();
  const raw = /^https?:\/\//i.test(value) && URL.canParse(value) ? safeDecode(new URL(value).pathname) : value;
  const base = path.basename(raw);
  return safeName(base.slice(0, base.length - path.extname(base).length) || "video");
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
