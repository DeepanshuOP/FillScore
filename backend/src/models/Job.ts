import mongoose, { Schema, Types } from 'mongoose';

/**
 * The Mongo-backed job queue (order of 2026-12-05, phase C). One document per job; every state change is one atomic update on it, so any
 * process that can reach the database can be a worker and any process can serve its status. Writers: backend/src/jobs/queue.ts only.
 *
 * state: queued -> leased -> succeeded | queued (retry, with runAt in the future) | dead. A leased job whose lease ran out is claimed again.
 * slot: while a job is leased it holds slot 0..limit-1 of its (account, type); a unique partial index makes the claim of a taken slot fail,
 * which is the per-account concurrency limit.
 */
export type JobType = 'sync' | 'review' | 'webhook';
export type JobState = 'queued' | 'leased' | 'succeeded' | 'dead';

export interface JobEvent { seq: number; type: string; data?: unknown; at: Date }

export interface JobDocument {
    _id: Types.ObjectId;
    accountId: string;
    type: JobType;
    idempotencyKey: string;
    payload: unknown;
    state: JobState;
    attempts: number;
    maxAttempts: number;
    runAt: Date;
    leaseOwner?: string | null;
    leaseExpiresAt?: Date | null;
    slot?: number | null;
    events: JobEvent[];
    eventSeq: number;
    result?: unknown;
    lastError?: string | null;
    /** Set when the job succeeds or dies; absent while queued or leased. The TTL index below deletes a finished job 30 days later. */
    finishedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

/** F2 (order of 2026-12-07): a finished job is kept 30 days, then MongoDB's TTL monitor deletes it (it runs about once a minute). */
export const JOB_RETENTION_S = 30 * 86_400;

const JobSchema = new Schema<JobDocument>({
    accountId: { type: String, required: true },
    type: { type: String, enum: ['sync', 'review', 'webhook'], required: true },
    idempotencyKey: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, default: null },
    state: { type: String, enum: ['queued', 'leased', 'succeeded', 'dead'], required: true, default: 'queued' },
    attempts: { type: Number, required: true, default: 0 },
    maxAttempts: { type: Number, required: true, default: 3 },
    runAt: { type: Date, required: true },
    leaseOwner: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    slot: { type: Number, default: null },
    events: { type: [new Schema({ seq: Number, type: String, data: Schema.Types.Mixed, at: Date }, { _id: false })], default: [] },
    eventSeq: { type: Number, required: true, default: 0 },
    result: { type: Schema.Types.Mixed, default: null },
    lastError: { type: String, default: null },
    finishedAt: { type: Date },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
}, { collection: 'jobs', minimize: false });

// the idempotency key: one job per (account, type, key)
JobSchema.index({ accountId: 1, type: 1, idempotencyKey: 1 }, { unique: true });
// the concurrency limit: at most one LEASED job per (account, type, slot)
JobSchema.index({ accountId: 1, type: 1, slot: 1 }, { unique: true, partialFilterExpression: { state: 'leased' } });
// the claim query: due queued jobs, and leased jobs whose lease ran out
JobSchema.index({ state: 1, runAt: 1 });
JobSchema.index({ state: 1, leaseExpiresAt: 1 });
// retention: only finished jobs carry finishedAt, so a queued or leased job never expires
JobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: JOB_RETENTION_S });

export const Job = mongoose.model<JobDocument>('Job', JobSchema);
