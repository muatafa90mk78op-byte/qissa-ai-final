// Explicit ingestion job state machine (spec §08). Every transition is persisted
// in `job_events`, so the workspace can show exactly where a source is.
export const STATES = {
  CREATED: 'CREATED',
  VALIDATING_SOURCE: 'VALIDATING_SOURCE',
  METADATA_ONLY: 'METADATA_ONLY',
  IMPORTING: 'IMPORTING',
  VERIFYING_MEDIA: 'VERIFYING_MEDIA',
  READY_FOR_PROCESSING: 'READY_FOR_PROCESSING',
  IMPORT_FAILED: 'IMPORT_FAILED',
}

export const TERMINAL_STATES = new Set([
  STATES.METADATA_ONLY,
  STATES.READY_FOR_PROCESSING,
  STATES.IMPORT_FAILED,
])

export function isTerminal(state) {
  return TERMINAL_STATES.has(state)
}

// Human-readable diagnostic codes paired with the state they occur in.
export const ERROR_CODES = {
  INVALID_URL: 'INVALID_URL',
  UNSUPPORTED_PROVIDER: 'UNSUPPORTED_PROVIDER',
  YOUTUBE_METADATA_ONLY: 'YOUTUBE_METADATA_ONLY',
  GDRIVE_AUTH_REQUIRED: 'GDRIVE_AUTH_REQUIRED',
  UNREACHABLE_SOURCE: 'UNREACHABLE_SOURCE',
  PRIVATE_NETWORK_BLOCKED: 'PRIVATE_NETWORK_BLOCKED',
  NOT_MEDIA: 'NOT_MEDIA',
  SOURCE_TOO_LARGE: 'SOURCE_TOO_LARGE',
  EMPTY_FILE: 'EMPTY_FILE',
  UNVERIFIABLE_MEDIA: 'UNVERIFIABLE_MEDIA',
  NO_VIDEO_STREAM: 'NO_VIDEO_STREAM',
  UPLOAD_TOO_LARGE: 'UPLOAD_TOO_LARGE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
}

// Copy that must never be replaced by a generic message (spec §06).
export const ERROR_MESSAGES = {
  [ERROR_CODES.YOUTUBE_METADATA_ONLY]:
    'Video information was found, but an authorized media file is not available for processing from this link. Upload the original file or choose an authorized cloud source to continue.',
  [ERROR_CODES.GDRIVE_AUTH_REQUIRED]:
    'Google Drive access needs an authorized Google account connection, which is not configured yet. Upload the original file to continue.',
  [ERROR_CODES.INVALID_URL]: 'That does not look like a valid video link.',
  [ERROR_CODES.UNSUPPORTED_PROVIDER]:
    'This provider is not supported for authorized media import yet. Upload the original file instead.',
  [ERROR_CODES.UNREACHABLE_SOURCE]: 'The source could not be reached. Check the link and try again.',
  [ERROR_CODES.PRIVATE_NETWORK_BLOCKED]:
    'The link points to a private or internal network address, which is not allowed.',
  [ERROR_CODES.NOT_MEDIA]:
    'That link returned a web page or a non-video file, not a video stream.',
  [ERROR_CODES.SOURCE_TOO_LARGE]: 'The source file is larger than the allowed limit.',
  [ERROR_CODES.EMPTY_FILE]: 'The file is empty or incomplete.',
  [ERROR_CODES.UNVERIFIABLE_MEDIA]:
    'The file could not be verified as playable video, so it was not imported.',
  [ERROR_CODES.NO_VIDEO_STREAM]: 'The file has no video stream, so it cannot be clipped.',
  [ERROR_CODES.UPLOAD_TOO_LARGE]: 'The upload exceeds the allowed size.',
  [ERROR_CODES.INTERNAL_ERROR]: 'Something went wrong while importing this source.',
}
