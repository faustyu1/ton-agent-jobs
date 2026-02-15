export { JobBoard } from '../../build/JobBoard/tact_JobBoard';
export { AgentJob } from '../../build/JobBoard/tact_AgentJob';

export type {
    CreateJob,
    UpdateFee,
    InitJob,
    ClaimJob,
    SubmitResult,
    ApproveResult,
    RejectResult,
    Cancel,
    ForceComplete,
    Refund,
    JobDetails,
    BoardStats,
} from '../../build/JobBoard/tact_JobBoard';

export enum JobStatus {
    Open = 0,
    Claimed = 1,
    Submitted = 2,
    Completed = 3,
    Cancelled = 4,
    Disputed = 5,
}

export interface CreateJobParams {
    description: string;
    deadline: number;
    rewardTon: string;
    maxWorkers?: number;
}

export interface SubmitResultParams {
    resultHash: bigint;
}

export interface RejectResultParams {
    reason: string;
}

export interface JobInfo {
    jobId: bigint;
    poster: string;
    description: string;
    reward: bigint;
    deadline: bigint;
    status: JobStatus;
    worker: string | null;
    resultHash: bigint;
    createdAt: bigint;
    platformFeePercent: bigint;
}
