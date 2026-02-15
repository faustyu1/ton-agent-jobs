import { Blockchain, SandboxContract, TreasuryContract, printTransactionFees } from '@ton/sandbox';
import { toNano, Address } from '@ton/core';
import { JobBoard } from '../build/JobBoard/tact_JobBoard';
import { AgentJob } from '../build/JobBoard/tact_AgentJob';
import '@ton/test-utils';

describe('Agent Job Board Protocol', () => {
    let blockchain: Blockchain;
    let deployer: SandboxContract<TreasuryContract>;
    let poster: SandboxContract<TreasuryContract>;     // Agent A — posts jobs
    let worker: SandboxContract<TreasuryContract>;      // Agent B — claims & completes
    let outsider: SandboxContract<TreasuryContract>;    // Unauthorized party
    let jobBoard: SandboxContract<JobBoard>;

    const FUTURE_DEADLINE = () => BigInt(Math.floor(Date.now() / 1000) + 3600); // 1 hour from now
    const PAST_DEADLINE = () => BigInt(Math.floor(Date.now() / 1000) - 3600);   // 1 hour ago

    beforeEach(async () => {
        blockchain = await Blockchain.create();

        deployer = await blockchain.treasury('deployer');
        poster = await blockchain.treasury('poster');
        worker = await blockchain.treasury('worker');
        outsider = await blockchain.treasury('outsider');

        // Deploy JobBoard
        jobBoard = blockchain.openContract(await JobBoard.fromInit());
        const deployResult = await jobBoard.send(
            deployer.getSender(),
            { value: toNano('0.5') },
            {
                $$type: 'CreateJob',
                description: 'Deploy trigger',
                deadline: FUTURE_DEADLINE(),
                maxWorkers: 1n,
            }
        );
    });

    // ============================================================
    // 1. Deployment & Initialization
    // ============================================================

    describe('Deployment', () => {
        it('should deploy JobBoard correctly', async () => {
            const stats = await jobBoard.getStats();
            expect(stats.$$type).toBe('BoardStats');
            expect(stats.platformFee).toBe(250n); // 2.5%
            expect(stats.owner).toEqualAddress(deployer.address);
        });

        it('should start with jobCount = 1 (deploy job created)', async () => {
            const count = await jobBoard.getJobCount();
            expect(count).toBe(1n);
        });
    });

    // ============================================================
    // 2. Job Creation
    // ============================================================

    describe('Job Creation', () => {
        it('should create a job with escrow', async () => {
            const countBefore = await jobBoard.getJobCount();

            const result = await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Analyze new mints in the last hour and send PDF report',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: jobBoard.address,
                success: true,
            });

            const countAfter = await jobBoard.getJobCount();
            expect(countAfter).toBe(countBefore + 1n);

            // Verify child contract was deployed
            const jobAddress = await jobBoard.getJobAddress(countBefore);
            const agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));
            const details = await agentJob.getJobDetails();

            expect(details.poster).toEqualAddress(poster.address);
            expect(details.description).toBe('Analyze new mints in the last hour and send PDF report');
            expect(details.status).toBe(0n); // STATUS_OPEN
        });

        it('should reject jobs with insufficient reward', async () => {
            const result = await jobBoard.send(
                poster.getSender(),
                { value: toNano('0.01') },
                {
                    $$type: 'CreateJob',
                    description: 'Too cheap job',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: jobBoard.address,
                success: false,
            });
        });
    });

    // ============================================================
    // 3. Job Claiming
    // ============================================================

    describe('Job Claiming', () => {
        let agentJob: SandboxContract<AgentJob>;

        beforeEach(async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Test job for claiming',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));
        });

        it('should allow a worker to claim an open job', async () => {
            const result = await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );

            expect(result.transactions).toHaveTransaction({
                from: worker.address,
                to: agentJob.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(1n); // STATUS_CLAIMED

            const assignedWorker = await agentJob.getWorker();
            expect(assignedWorker).toEqualAddress(worker.address);
        });

        it('should prevent double-claiming', async () => {
            // First claim
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );

            // Second claim by outsider
            const result = await agentJob.send(
                outsider.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );

            expect(result.transactions).toHaveTransaction({
                from: outsider.address,
                to: agentJob.address,
                success: false,
            });
        });

        it('should prevent poster from claiming own job', async () => {
            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: agentJob.address,
                success: false,
            });
        });
    });

    // ============================================================
    // 4. Result Submission
    // ============================================================

    describe('Result Submission', () => {
        let agentJob: SandboxContract<AgentJob>;

        beforeEach(async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Test job for submission',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));

            // Worker claims
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );
        });

        it('should allow worker to submit result', async () => {
            const resultHash = 123456789n;

            const result = await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash }
            );

            expect(result.transactions).toHaveTransaction({
                from: worker.address,
                to: agentJob.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(2n); // STATUS_SUBMITTED

            const details = await agentJob.getJobDetails();
            expect(details.resultHash).toBe(resultHash);
        });

        it('should prevent non-worker from submitting', async () => {
            const result = await agentJob.send(
                outsider.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash: 999n }
            );

            expect(result.transactions).toHaveTransaction({
                from: outsider.address,
                to: agentJob.address,
                success: false,
            });
        });
    });

    // ============================================================
    // 5. Approval & Payout
    // ============================================================

    describe('Approval & Payout', () => {
        let agentJob: SandboxContract<AgentJob>;

        beforeEach(async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Test job for approval',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));

            // Worker claims and submits
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash: 42n }
            );
        });

        it('should approve and pay the worker', async () => {
            const workerBalanceBefore = await worker.getBalance();

            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ApproveResult' }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: agentJob.address,
                success: true,
            });

            // Worker should receive payout
            expect(result.transactions).toHaveTransaction({
                from: agentJob.address,
                to: worker.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(3n); // STATUS_COMPLETED

            // Worker balance should increase
            const workerBalanceAfter = await worker.getBalance();
            expect(workerBalanceAfter).toBeGreaterThan(workerBalanceBefore);
        });

        it('should prevent non-poster from approving', async () => {
            const result = await agentJob.send(
                outsider.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ApproveResult' }
            );

            expect(result.transactions).toHaveTransaction({
                from: outsider.address,
                to: agentJob.address,
                success: false,
            });
        });

        it('should send platform fee to JobBoard', async () => {
            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ApproveResult' }
            );

            // Fee should be sent to the parent (JobBoard)
            expect(result.transactions).toHaveTransaction({
                from: agentJob.address,
                to: jobBoard.address,
                success: true,
            });
        });
    });

    // ============================================================
    // 6. Rejection & Dispute
    // ============================================================

    describe('Rejection & Dispute', () => {
        let agentJob: SandboxContract<AgentJob>;

        beforeEach(async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Test job for rejection',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));

            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash: 777n }
            );
        });

        it('should allow poster to reject result', async () => {
            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'RejectResult', reason: 'Incorrect data in report' }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: agentJob.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(5n); // STATUS_DISPUTED

            const details = await agentJob.getJobDetails();
            expect(details.resultHash).toBe(0n); // Reset
        });

        it('should allow worker to resubmit after rejection', async () => {
            // Reject
            await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'RejectResult', reason: 'Bad data' }
            );

            // Resubmit
            const result = await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash: 888n }
            );

            expect(result.transactions).toHaveTransaction({
                from: worker.address,
                to: agentJob.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(2n); // STATUS_SUBMITTED again
        });
    });

    // ============================================================
    // 7. Cancellation
    // ============================================================

    describe('Cancellation', () => {
        let agentJob: SandboxContract<AgentJob>;

        beforeEach(async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Test job for cancellation',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));
        });

        it('should allow poster to cancel unclaimed job', async () => {
            const posterBalanceBefore = await poster.getBalance();

            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'Cancel' }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: agentJob.address,
                success: true,
            });

            // Refund sent back to poster
            expect(result.transactions).toHaveTransaction({
                from: agentJob.address,
                to: poster.address,
                success: true,
            });

            const status = await agentJob.getStatus();
            expect(status).toBe(4n); // STATUS_CANCELLED
        });

        it('should prevent cancelling a claimed job', async () => {
            // Worker claims first
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );

            // Try to cancel
            const result = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'Cancel' }
            );

            expect(result.transactions).toHaveTransaction({
                from: poster.address,
                to: agentJob.address,
                success: false,
            });
        });

        it('should prevent non-poster from cancelling', async () => {
            const result = await agentJob.send(
                outsider.getSender(),
                { value: toNano('0.05') },
                { $$type: 'Cancel' }
            );

            expect(result.transactions).toHaveTransaction({
                from: outsider.address,
                to: agentJob.address,
                success: false,
            });
        });
    });

    // ============================================================
    // 8. Platform Fee Update
    // ============================================================

    describe('Platform Fee', () => {
        it('should allow owner to update fee', async () => {
            const result = await jobBoard.send(
                deployer.getSender(),
                { value: toNano('0.05') },
                { $$type: 'UpdateFee', newFee: 500n } // 5%
            );

            expect(result.transactions).toHaveTransaction({
                from: deployer.address,
                to: jobBoard.address,
                success: true,
            });

            const fee = await jobBoard.getPlatformFee();
            expect(fee).toBe(500n);
        });

        it('should prevent non-owner from updating fee', async () => {
            const result = await jobBoard.send(
                outsider.getSender(),
                { value: toNano('0.05') },
                { $$type: 'UpdateFee', newFee: 500n }
            );

            expect(result.transactions).toHaveTransaction({
                from: outsider.address,
                to: jobBoard.address,
                success: false,
            });
        });

        it('should reject fee above 10%', async () => {
            const result = await jobBoard.send(
                deployer.getSender(),
                { value: toNano('0.05') },
                { $$type: 'UpdateFee', newFee: 1500n } // 15% - too high
            );

            expect(result.transactions).toHaveTransaction({
                from: deployer.address,
                to: jobBoard.address,
                success: false,
            });
        });
    });

    // ============================================================
    // 9. Getters
    // ============================================================

    describe('Getters', () => {
        it('should return correct job address', async () => {
            const addr = await jobBoard.getJobAddress(0n);
            expect(addr).toBeDefined();
        });

        it('should return board stats', async () => {
            const stats = await jobBoard.getStats();
            expect(stats.jobCount).toBeGreaterThanOrEqual(1n);
            expect(stats.platformFee).toBe(250n);
            expect(stats.owner).toEqualAddress(deployer.address);
        });

        it('should return full job details', async () => {
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('2') },
                {
                    $$type: 'CreateJob',
                    description: 'Detailed getter test',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            const agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));
            const details = await agentJob.getJobDetails();

            expect(details.$$type).toBe('JobDetails');
            expect(details.jobId).toBe(countBefore);
            expect(details.poster).toEqualAddress(poster.address);
            expect(details.description).toBe('Detailed getter test');
            expect(details.status).toBe(0n);
            expect(details.worker).toBeNull();
            expect(details.resultHash).toBe(0n);
            expect(details.platformFeePercent).toBe(250n);
        });
    });

    // ============================================================
    // 10. Full Happy-Path E2E Flow
    // ============================================================

    describe('End-to-End Flow', () => {
        it('should complete the full job lifecycle', async () => {
            // 1. Create job
            const countBefore = await jobBoard.getJobCount();
            await jobBoard.send(
                poster.getSender(),
                { value: toNano('5') },
                {
                    $$type: 'CreateJob',
                    description: 'Generate a comprehensive trading report for STON.fi pools with >$100k TVL',
                    deadline: FUTURE_DEADLINE(),
                    maxWorkers: 1n,
                }
            );

            const jobAddress = await jobBoard.getJobAddress(countBefore);
            const agentJob = blockchain.openContract(AgentJob.fromAddress(jobAddress));

            // 2. Worker claims
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ClaimJob' }
            );
            expect(await agentJob.getStatus()).toBe(1n);

            // 3. Worker submits result
            const reportHash = BigInt('0x' + 'a'.repeat(64)); // Simulate SHA256
            await agentJob.send(
                worker.getSender(),
                { value: toNano('0.05') },
                { $$type: 'SubmitResult', resultHash: reportHash }
            );
            expect(await agentJob.getStatus()).toBe(2n);

            // 4. Poster approves
            const workerBalanceBefore = await worker.getBalance();
            const approveResult = await agentJob.send(
                poster.getSender(),
                { value: toNano('0.05') },
                { $$type: 'ApproveResult' }
            );

            // 5. Verify completion
            expect(await agentJob.getStatus()).toBe(3n);

            // Worker received funds
            expect(approveResult.transactions).toHaveTransaction({
                from: agentJob.address,
                to: worker.address,
                success: true,
            });

            // Platform fee sent to JobBoard
            expect(approveResult.transactions).toHaveTransaction({
                from: agentJob.address,
                to: jobBoard.address,
                success: true,
            });

            const workerBalanceAfter = await worker.getBalance();
            expect(workerBalanceAfter).toBeGreaterThan(workerBalanceBefore);

            console.log('\n🎯 E2E Flow completed successfully!');
            console.log('   Job: Generate trading report');
            console.log('   Status: COMPLETED ✅');
            console.log(`   Worker got paid: ${(workerBalanceAfter - workerBalanceBefore).toString()} nanoTON`);
        });
    });
});
