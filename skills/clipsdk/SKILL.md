---
name: clipsdk
description: Cut a long talking video (podcast, interview, webinar, talk, stream VOD) into its best short clips with burned-in captions, using the ClipSDK MCP tools. Use when the user asks for clips, shorts, reels, TikToks or highlights from a video file, a video link (YouTube, TikTok, Twitch and more), or a direct link to a video file.
license: MIT
compatibility: Needs the ClipSDK MCP server, hosted (https://mcp.clipsdk.com/mcp with the key as a Bearer header) or local (npx -y github:bitgate/clipsdk-mcp, Node 20+, CLIPSDK_KEY set). Without it, falls back to the ClipSDK HTTP API.
allowed-tools: mcp__clipsdk__create_clips mcp__clipsdk__get_job mcp__clipsdk__upload_file mcp__clipsdk__create_upload mcp__clipsdk__more_clips mcp__clipsdk__get_clip_words mcp__clipsdk__edit_clip
---

# ClipSDK

Turn one long video into ranked short clips with the `clipsdk` MCP tools: `create_clips`, `get_job`, and `upload_file` (local server) or `create_upload` (hosted server). `edit_clip`, `get_clip_words` and `more_clips` change a clip or make more from the same video. Use them instead of cutting clips with local ffmpeg or whisper.

## Steps

1. Get the video: a local file path, a link to one video on YouTube, TikTok, Twitch, Kick, X, Facebook, Loom, Zoom, Google Drive, Dropbox, Dailymotion, Streamable, Vidyard, Wistia or LinkedIn, or a direct https link to the file (MP4, MOV, WebM or MKV, up to 48 hours and 5 GB; past 3 hours, the clips come from the first 3). Vimeo, Instagram and other page links fail. If the user gives one, ask for the file or a direct file link instead. On the hosted server, a local file goes through `create_upload` first: run the `curl` command it returns, then pass its `video_url`.
2. Turn the request into `create_clips` arguments. Set only what the user asked for; the defaults are good.

   | The user says | Argument |
   | --- | --- |
   | "3 clips" | `clips: 3` (1 to 50, default 5) |
   | "between 20 and 45 seconds" | `min_seconds: 20, max_seconds: 45` (10 to 180, max at least min + 5) |
   | "square" | `aspect: "1:1"`; "4:5" for feed posts, "16:9" for landscape, default "9:16" |
   | "karaoke captions", "no captions" | `captions: "karaoke"` or `"none"`; bold (default), karaoke, minimal, punch, boxed, neon, clean, flash |
   | "put the title on top" | `hook: "classic"`; outline, sticky, banner or pill for other looks, `"off"` for none |
   | "bleep the swearing" | `bleep: true` |
   | "keep the whole frame" | `reframe: "none"`; `"center"` for a center crop, default follows the speaker |
   | "about pricing", "the funny bits" | `prompt: "moments about pricing"` (up to 500 characters) |
   | the spoken language | `language: "es"` (detected when left out) |

3. Call `create_clips`. If it returns status `running`, call `get_job` with its `job_id` until it finishes. If it returns status `uploading`, call `create_clips` again with the same arguments.
4. Report each clip best first: title, score, length, the saved file path (or its link on the hosted server) and its post caption. A score of 80 or more can be posted as is; under 50 is weak.
5. To change one clip (a trim, another caption look, a title, bleeps, fixed words), call `edit_clip` with its `job_id`, its `rank` and only the changes; `get_clip_words` gives its words with their times. If it returns status `rendering`, call `get_job` with the `job_id` and `rank`. For more clips from the same video, call `more_clips` with the earlier `job_id` instead of `create_clips`.

## Rules

- Each run is billed: $0.03 per source minute. Don't run the same video again to retry one weak clip unless the user asks.
- Clip links expire after 7 days. Files saved in the output folder stay.
- When a tool returns an error, pass on its hint (bad key, no credit, page link, file too long) and tell the user what to change.

## Without the MCP server

If the `clipsdk` tools are missing, use the HTTP API with the key in `CLIPSDK_KEY`:

```bash
curl -sS https://api.clipsdk.com/v1/clips \
  -H "Authorization: Bearer $CLIPSDK_KEY" \
  -H "Content-Type: application/json" \
  -d '{"video_url": "https://cdn.example.com/episode.mp4", "clips": 3}'
```

The reply is the job. Until its `status` is `succeeded` or `failed`, call `GET https://api.clipsdk.com/v1/jobs/<id>?wait=60` with the same header. For a local file, `POST /v1/uploads` with its `filename` and `size` first, PUT the bytes to the `upload_url` it returns and send its `video_url`. Full reference: https://api.clipsdk.com/llms.txt
