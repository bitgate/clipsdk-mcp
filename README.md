# ClipSDK MCP Server: Automate Podcast & YouTube Video Clipping + Captions for AI Agents

ClipSDK MCP Server lets AI coding agents (Claude Code, Claude Desktop, Cursor, VS Code, Windsurf, Codex, and Gemini CLI) turn long podcasts, YouTube videos, interviews, webinars, and stream VODs into vertical 9:16 short clips with active-speaker reframing, 8 burned-in caption presets, hook headlines, SRT/VTT subtitles, and word-level post-render edits. Everything runs in the cloud on [ClipSDK](https://clipsdk.com) with no local ffmpeg, whisper, or GPU required. Pricing is pay-as-you-go at `$0.03/source min` (`$0.02/min` past 2,000 source min/UTC month), billed per second, with your first video up to 60 minutes free (`$0`) and failed jobs billed `$0`.

```text
> cut ./episode-42.mp4 into 5 vertical clips with karaoke captions and a classic title hook
> clip https://www.youtube.com/watch?v=... into 8 Shorts about pricing, 25-50 s each
> inspect the words in clip 1, trim out the first 4 seconds, and switch captions to neon
```

Connect it two ways, both with a ClipSDK API key (`csdk_live_...`) from [clipsdk.com/dashboard/keys](https://clipsdk.com/dashboard/keys):

- **Hosted**: `https://mcp.clipsdk.com/mcp` (Streamable HTTP, POST only, Bearer auth, no OAuth). Nothing to install; clips come back as 7-day download links.
- **Local**: this package over stdio (`npx -y github:bitgate/clipsdk-mcp`, Node 20+). Automatically uploads local video files up to 5 GB and saves rendered MP4s, JPG posters, and SRT/VTT subtitles directly into `./clipsdk-output/<video>/`.

## Hosted Server

`https://mcp.clipsdk.com/mcp` speaks Streamable HTTP (POST only) and authenticates with a Bearer header. It has no OAuth sign-in, so it works directly in MCP clients where you can configure custom headers (not as a claude.ai or ChatGPT OAuth connector).

### Claude Code

```bash
claude mcp add --transport http clipsdk https://mcp.clipsdk.com/mcp --header "Authorization: Bearer csdk_live_xxx"
```

### Cursor

`~/.cursor/mcp.json` (or `.cursor/mcp.json` in your project):

```json
{
  "mcpServers": {
    "clipsdk": {
      "url": "https://mcp.clipsdk.com/mcp",
      "headers": { "Authorization": "Bearer csdk_live_xxx" }
    }
  }
}
```

### VS Code

`.vscode/mcp.json` (prompts for your key once and stores it encrypted):

```json
{
  "inputs": [{ "type": "promptString", "id": "clipsdk-key", "description": "ClipSDK API key", "password": true }],
  "servers": {
    "clipsdk": {
      "type": "http",
      "url": "https://mcp.clipsdk.com/mcp",
      "headers": { "Authorization": "Bearer ${input:clipsdk-key}" }
    }
  }
}
```

### Windsurf

Open the MCP config file in Cascade's MCP menu and add:

```json
{
  "mcpServers": {
    "clipsdk": {
      "serverUrl": "https://mcp.clipsdk.com/mcp",
      "headers": { "Authorization": "Bearer csdk_live_xxx" }
    }
  }
}
```

### Codex

`~/.codex/config.toml`, with `CLIPSDK_KEY` exported in your environment:

```toml
[mcp_servers.clipsdk]
url = "https://mcp.clipsdk.com/mcp"
bearer_token_env_var = "CLIPSDK_KEY"
```

### Gemini CLI

```bash
gemini mcp add --transport http --header "Authorization: Bearer csdk_live_xxx" clipsdk https://mcp.clipsdk.com/mcp
```

### Hosted Tools

| Tool | What it does |
| --- | --- |
| `create_clips` | Turns a long video (`video_url`: YouTube/TikTok/Twitch/etc. link, direct file URL, or `video_url` from `create_upload`) into 1-50 short clips (10-180 s) with `aspect`, `reframe`, `captions`, `hook`, `bleep`, `language`, `prompt`, `webhook_url`, `wait_s` (0-60 s, default 50), and `idempotency_key`. |
| `get_job` | Waits on a running job by `job_id` (and `wait_s`) and returns its clip links or failure reason. |
| `create_upload` | Takes a file's name (`filename`) and exact `size` in bytes (up to 5 GB), and returns `upload_url`, `video_url`, and the `curl` command to upload the file straight to storage. |
| `more_clips` | Generates additional clips from an earlier finished job (`job_id`, under 7 days old), skipping moments already clipped. |
| `get_clip_words` | Returns a clip's spoken words with exact word-level timestamps (`segment_s` and `words[]`) before trimming or fixing captions. |
| `edit_clip` | Re-renders a single clip with a new `trim`, `aspect`, `reframe`, `captions`, `hook`, `bleep`, or corrected `words` (paid accounts; up to 20 edits/clip, 100/day). |

Clip links work for 7 days without an API key and support HTTP `Range` requests. Same pricing and limits as the local server.

## Local Server

The local stdio server runs via `npx -y github:bitgate/clipsdk-mcp` (Node 20+), uploads local MP4/MOV/WebM/MKV files automatically, and saves rendered clips straight to your project folder.

### Claude Code

```bash
claude mcp add clipsdk --env CLIPSDK_KEY=csdk_live_xxx -- npx -y github:bitgate/clipsdk-mcp
```

Add `--scope project` to share it with your team through `.mcp.json`.

### Cursor

`.cursor/mcp.json` in your project (or `~/.cursor/mcp.json` for every project):

```json
{
  "mcpServers": {
    "clipsdk": {
      "command": "npx",
      "args": ["-y", "github:bitgate/clipsdk-mcp"],
      "env": { "CLIPSDK_KEY": "csdk_live_xxx" }
    }
  }
}
```

### Claude Desktop

Settings > Developer > Edit Config (`claude_desktop_config.json`). Desktop has no project folder, so pass absolute file paths and set `CLIPSDK_OUTPUT_DIR`:

```json
{
  "mcpServers": {
    "clipsdk": {
      "command": "npx",
      "args": ["-y", "github:bitgate/clipsdk-mcp"],
      "env": { "CLIPSDK_KEY": "csdk_live_xxx", "CLIPSDK_OUTPUT_DIR": "~/Movies/clipsdk" }
    }
  }
}
```

### VS Code

`.vscode/mcp.json` (prompts for your key once and stores it encrypted):

```json
{
  "inputs": [{ "type": "promptString", "id": "clipsdk-key", "description": "ClipSDK API key", "password": true }],
  "servers": {
    "clipsdk": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:bitgate/clipsdk-mcp"],
      "env": { "CLIPSDK_KEY": "${input:clipsdk-key}" }
    }
  }
}
```

### Windsurf

Settings > Cascade > MCP Servers > View raw config, then add the same `mcpServers` entry as Cursor.

### Agent Skill

Install [`skills/clipsdk/SKILL.md`](skills/clipsdk/SKILL.md) so Claude Code knows when to call ClipSDK and how to map requests like "5 karaoke Shorts about pricing" into tool arguments:

```bash
mkdir -p ~/.claude/skills/clipsdk
curl -fsSL https://raw.githubusercontent.com/bitgate/clipsdk-mcp/master/skills/clipsdk/SKILL.md -o ~/.claude/skills/clipsdk/SKILL.md
```

Then ask for clips, or run `/clipsdk ./episode-42.mp4`. Place it in `.claude/skills/clipsdk/` in a repo to share it with your team. For REST API skills, curl/Python/Node workflows, and webhook verification examples, see [bitgate/clipsdk-api-skills](https://github.com/bitgate/clipsdk-api-skills).

## Local MCP Tools

All 6 tools registered by `clipsdk-mcp`:

| Tool | What it does |
| --- | --- |
| `create_clips` | Cuts a local video file or URL into 1-50 ranked short clips (10-180 s) with active-speaker reframing, burned-in captions, and optional hook headlines, then saves them to disk. Waits up to `CLIPSDK_WAIT_S` seconds before returning a `job_id`. |
| `get_job` | Continues waiting on a running `create_clips` or `more_clips` job (`job_id`) and saves its clips on completion. Pass `rank` to wait for a running `edit_clip` render and save just that clip. Also inspects jobs started via the REST API. |
| `upload_file` | Uploads a local video (`path`, MP4/MOV/WebM/MKV up to 5 GB) and returns a `video_url` valid for 7 days. `create_clips` uploads local paths automatically, so use this only to reuse one file across multiple calls or pass its `video_url` elsewhere. |
| `more_clips` | Creates additional clips from the video of a finished job (`job_id`, under 7 days old) without re-uploading, skipping moments already clipped. Accepts all `create_clips` options. |
| `get_clip_words` | Fetches a clip's spoken words with word-level timestamps (`segment_s` and `words[{text, start_s, end_s}]`) by `job_id` and `rank` (`1` is best) so you can choose exact trim cuts or fix caption words before calling `edit_clip`. |
| `edit_clip` | Re-renders one finished clip (`job_id`, `rank`) with only the fields you pass: `trim`, `aspect`, `reframe`, `captions`, `keyword_color`, `pop_in`, `hook`, `hook_text`, `bleep`, or corrected `words` (paid accounts; up to 20 edits/clip, 100 edits/day). |

### `create_clips` & `more_clips` Parameters

`create_clips` requires `video`; `more_clips` requires `job_id`. Both accept:

| Parameter | Values | Default |
| --- | --- | --- |
| `clips` | `1`-`50` (up to 20 on free accounts; up to 50 on paid accounts). Fewer come back when the video has fewer strong moments. | `5` |
| `min_seconds` | Shortest clip in seconds: `10`-`180` (up to 90 on free accounts; `min_seconds + 5 <= 180`). | `20` |
| `max_seconds` | Longest clip in seconds: `10`-`180` (up to 90 on free accounts), at least `min_seconds + 5`. | `60` |
| `aspect` | `9:16` (1080x1920), `1:1` (1080x1080), `4:5` (1080x1350), or `16:9` (1920x1080). | `9:16` |
| `reframe` | `auto` follows the active speaker, `center` crops the middle, `none` shows the whole frame over a blurred copy. | `auto` |
| `captions` | Burned-in preset: `bold`, `karaoke`, `minimal`, `punch`, `boxed`, `neon`, `clean`, `flash`, or `none`. SRT and VTT files are returned either way. | `bold` |
| `hook` | Burned-in opening title look: `off`, `classic`, `outline`, `sticky`, `banner`, or `pill`. | `off` |
| `bleep` | `true` bleeps swear words in the audio and stars them out in captions, SRT/VTT, and hook. | `false` |
| `language` | Spoken language ISO 639-1 code such as `en` or `es`. | Auto-detected |
| `prompt` | Topic focus, up to 500 characters (e.g. `moments about pricing`). | |
| `webhook_url` | HTTPS URL (default port, no `user:pass@`) receiving a signed POST (`Clipsdk-Signature`) on completion. | |
| `save` | `false` returns 7-day download links instead of saving files to disk. | `true` |

### `edit_clip` Parameters

Pass `job_id`, `rank` (`1` for best clip), optional `save` (default `true`), and at least one field to update:

| Parameter | Values |
| --- | --- |
| `trim` | `{ "start_s": number, "end_s": number }` in seconds from the clip's original start (`0` to `segment_s`), at least 3 s long. Later trims can restore earlier cuts. |
| `aspect` | `9:16`, `1:1`, `4:5`, or `16:9`. |
| `reframe` | `auto`, `center`, or `none`. |
| `captions` | `bold`, `karaoke`, `minimal`, `punch`, `boxed`, `neon`, `clean`, `flash`, or `none`. |
| `keyword_color` | Key word highlight color (`#RRGGBB`, `#RGB`, or color name such as `#FACC15`), or `null` for none. |
| `pop_in` | `true` makes each caption word pop in as spoken. |
| `hook` | `off`, `classic`, `outline`, `sticky`, `banner`, or `pill`. |
| `hook_text` | Custom opening title words (1-100 characters); adds a `classic` hook if the clip had none. |
| `bleep` | `true` bleeps swear words and stars them in captions; `false` restores them. |
| `words` | Full array of `{ "text", "start_s", "end_s" }` from `get_clip_words` with fixed caption text. |

## Workflow Examples

### 1. Podcast Episode to Captioned 9:16 Clips

```text
> cut ./podcast-ep42.mp4 into 6 vertical clips with karaoke captions, banner title hooks, and bleeped swearing
```

The agent calls `create_clips` (`video: "./podcast-ep42.mp4"`, `clips: 6`, `aspect: "9:16"`, `reframe: "auto"`, `captions: "karaoke"`, `hook: "banner"`, `bleep: true`), waits via `get_job` if rendering outlasts `CLIPSDK_WAIT_S`, and saves ranked files into a dedicated folder:

```text
clipsdk-output/podcast-ep42/
  01-why-pricing-pages-fail.mp4
  01-why-pricing-pages-fail.jpg
  02-the-metric-nobody-tracks.mp4
  02-the-metric-nobody-tracks.jpg
  captions/01-why-pricing-pages-fail.srt
  captions/01-why-pricing-pages-fail.vtt
  ...
```

Each clip result includes its title, viral score (`0`-`100`: `80+` ready to post as-is, `50`-`79` works with context, under `50` weak), source timestamps, reason picked, ready-to-post caption, and local paths. Running the same video again saves to `podcast-ep42-2/` so nothing is overwritten. Subtitles sit in `captions/` so media players do not stack them over burned-in captions.

### 2. YouTube URL to Vertical Shorts + Extra Cuts

```text
> turn https://www.youtube.com/watch?v=VIDEO_ID into 5 Shorts focused on customer acquisition, 30-55 seconds each, punch captions
> give me 5 more clips from that same job with minimal captions
```

The first prompt calls `create_clips` directly on the YouTube URL (no yt-dlp or local download needed). The second prompt calls `more_clips` with the returned `job_id`, skipping moments already clipped without re-fetching or re-uploading the video.

### 3. Word-Level Trim & Caption Edits

```text
> get the words for clip 1 of job_0123456789abcdefghij, trim off the intro up to "Here is the real reason", fix "Clip SDK" to "ClipSDK", and highlight keywords in #FACC15 with pop-in
```

The agent calls `get_clip_words` to inspect exact word timestamps, then calls `edit_clip` with `trim`, `words`, `keyword_color: "#FACC15"`, and `pop_in: true`. If rendering outlasts `CLIPSDK_WAIT_S`, the agent calls `get_job` with both `job_id` and `rank` until the edited MP4 lands on disk.

Clipping takes minutes: rendering runs roughly 2x clip length at 1080p30 (four clips at a time) plus analysis. Tools send MCP progress notifications where supported, and background uploads survive tool timeouts so repeating the same call resumes them cleanly.

## Pricing

Pay-as-you-go per second with zero monthly subscription fees:

- **Standard rate**: `$0.03` per minute of source video (`$0.02/min` past 2,000 source minutes in a UTC month), or `$0.03` per minute of delivered clips when higher.
- **Heavy sources**: Sources above 1080p, above 60 fps, or high bitrate (over 55 Mb/s H.264, or over 20 Mb/s other codecs) floor at `$0.08` per delivered clip minute (HDR alone does not change pricing).
- **Free first video**: Your account's first clips job on a source up to 60 minutes costs `$0`.
- **Failed jobs**: Failed jobs and failed clip renders cost `$0`.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `CLIPSDK_KEY` | | Required. Your `csdk_live_...` API key from [clipsdk.com/dashboard/keys](https://clipsdk.com/dashboard/keys). |
| `CLIPSDK_OUTPUT_DIR` | `clipsdk-output` | Local directory for saved clips (not a network share). Relative paths resolve against the project root without crossing symlinks; pass an absolute path to save elsewhere. |
| `CLIPSDK_WAIT_S` | `50` | Seconds a tool waits before returning a `job_id` (`0`-`300`). Keep below your client's tool timeout. |
| `CLIPSDK_BASE_URL` | `https://api.clipsdk.com` | API base URL. HTTPS required; plain HTTP allowed only for localhost. |

The project root resolves from `CLAUDE_PROJECT_DIR` when set by Claude Code, else the client's first workspace root, else the process working directory.

## Limits

- **Sources**: Up to 48 hours and 5 GB as MP4, MOV, WebM, or MKV with speech. Videos over 3 hours are clipped from their first 3 hours.
- **Supported video links**: Single-video links from YouTube, TikTok, Twitch, Kick, X, Facebook, Loom, Zoom, Google Drive, Dropbox, Dailymotion, Streamable, Vidyard, Wistia, or LinkedIn, or direct HTTP(S) file links. Other page links (such as Vimeo and Instagram), localhost/private hosts, non-default ports, and `user:pass@` URLs are rejected.
- **Account quotas**: 3 concurrent running jobs, 200 jobs per UTC day, and 20 GB of direct uploads per UTC day across account keys. Post-render edits: 20 per clip and 100 per UTC day on paid accounts.
- **Retention**: Clips and uploads stay available at `/f/` links for 7 days; files saved locally stay on your disk.
- **Local upload & download safety**: Only files whose header matches MP4, MOV, WebM, or MKV are uploaded; hidden files/directories (`.env`, `~/.ssh`) and network paths (`\\server\share`) are refused. Up to 32 GiB of outputs can be saved per job; stalled downloads (60 s idle or under ~64 KiB/s) stop cleanly while leaving the clip link in the result. Clips only download from the API's own `/f/` links and never write through symlinks inside the project or output folder.

## Links & Resources

- Product & Dashboard: [https://clipsdk.com](https://clipsdk.com)
- API Documentation: [https://docs.clipsdk.com](https://docs.clipsdk.com)
- Guides & Tutorials: [https://guides.clipsdk.com](https://guides.clipsdk.com)
- ClipSDK API Skills & REST Examples: [https://github.com/bitgate/clipsdk-api-skills](https://github.com/bitgate/clipsdk-api-skills)
- OpenAPI 3.1 Spec: [https://api.clipsdk.com/openapi.json](https://api.clipsdk.com/openapi.json)
- LLM-Friendly API Docs: [https://api.clipsdk.com/llms.txt](https://api.clipsdk.com/llms.txt)

## Development

```bash
npm ci
npm test            # unit + tool tests against a fake API
npm run typecheck
npm run bundle      # rebuilds dist/index.js, which is committed
npm run bundle:check
```

`dist/` is committed so `npx github:bitgate/clipsdk-mcp` starts immediately without a build step. See [AGENTS.md](AGENTS.md).

## License

MIT
