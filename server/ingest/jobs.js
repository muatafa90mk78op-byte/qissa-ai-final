import { query } from '../db.js'

export async function createJob(projectId, message) {
  const { rows } = await query(
    `insert into jobs (project_id, step, status, message) values ($1, $2, 'running', $3) returning *`,
    [projectId, 'CREATED', message || null],
  )
  const job = rows[0]
  await recordEvent(job.id, projectId, 'CREATED', message)
  return job
}

export async function recordEvent(jobId, projectId, state, message) {
  await query(
    'insert into job_events (job_id, project_id, state, message) values ($1, $2, $3, $4)',
    [jobId, projectId, state, message || null],
  )
}

export async function transition({ job, projectId, state, message, errorCode, status }) {
  await query(
    `update jobs set step = $2, status = $3, message = $4, error_code = $5, updated_at = now() where id = $1`,
    [job.id, state, status || 'running', message || null, errorCode || null],
  )
  await query(
    `update projects set state = $2, error_code = $3, error_message = $4, updated_at = now() where id = $1`,
    [projectId, state, errorCode || null, message || null],
  )
  await recordEvent(job.id, projectId, state, message)
}

export async function failJob({ job, projectId, code, message }) {
  await transition({ job, projectId, state: 'IMPORT_FAILED', message, errorCode: code, status: 'failed' })
}

export async function completeJob({ job, projectId, state, message }) {
  await transition({ job, projectId, state, message, status: 'completed' })
}
