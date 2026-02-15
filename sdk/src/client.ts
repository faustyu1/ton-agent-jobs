import { Address, toNano, ContractProvider, Sender, Contract } from '@ton/core';
import { TonClient } from '@ton/ton';
import { JobBoard } from '../../build/JobBoard/tact_JobBoard';
import { AgentJob } from '../../build/JobBoard/tact_AgentJob';
import { CreateJobParams, JobStatus, JobInfo, BoardStats } from './types';

export class JobBoardClient {
    private contract: JobBoard;

    constructor(addressOrContract: Address | JobBoard) {
        if (addressOrContract instanceof Address) {
            this.contract = JobBoard.fromAddress(addressOrContract);
        } else {
            this.contract = addressOrContract;
        }
    }

    getContract(): JobBoard {
        return this.contract;
    }

    static buildCreateJobMessage(params: CreateJobParams) {
        return {
            $$type: 'CreateJob' as const,
            description: params.description,
            deadline: BigInt(params.deadline),
            maxWorkers: BigInt(params.maxWorkers ?? 1),
        };
    }

    static buildUpdateFeeMessage(newFeeBasisPoints: number) {
        return {
            $$type: 'UpdateFee' as const,
            newFee: BigInt(newFeeBasisPoints),
        };
    }

    static async computeJobAddress(boardAddress: Address, jobId: bigint): Promise<Address> {
        const agentJob = await AgentJob.fromInit(boardAddress, jobId);
        return agentJob.address;
    }
}

export class AgentJobClient {
    private contract: AgentJob;

    constructor(addressOrContract: Address | AgentJob) {
        if (addressOrContract instanceof Address) {
            this.contract = AgentJob.fromAddress(addressOrContract);
        } else {
            this.contract = addressOrContract;
        }
    }

    getContract(): AgentJob {
        return this.contract;
    }

    static buildClaimMessage() {
        return { $$type: 'ClaimJob' as const };
    }

    static buildSubmitResultMessage(resultHash: bigint) {
        return {
            $$type: 'SubmitResult' as const,
            resultHash,
        };
    }

    static buildApproveMessage() {
        return { $$type: 'ApproveResult' as const };
    }

    static buildRejectMessage(reason: string) {
        return {
            $$type: 'RejectResult' as const,
            reason,
        };
    }

    static buildCancelMessage() {
        return { $$type: 'Cancel' as const };
    }

    static buildForceCompleteMessage() {
        return { $$type: 'ForceComplete' as const };
    }

    static buildRefundMessage() {
        return { $$type: 'Refund' as const };
    }
}
