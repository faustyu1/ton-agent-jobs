// MCP Server for the Agent Job Board protocol
// Exposes job board tools to any AI agent via Model Context Protocol

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Address, toNano, TonClient4 } from '@ton/ton';
import { JobBoard } from '../build/JobBoard/tact_JobBoard';
import { AgentJob } from '../build/JobBoard/tact_AgentJob';

const JOBBOARD_ADDRESS = process.env.JOBBOARD_ADDRESS || '';

function getClient() {
    const endpoint = process.env.TON_ENDPOINT || 'https://testnet.toncenter.com/api/v2/jsonRPC';
    return new TonClient4({ endpoint });
}

const server = new McpServer({
    name: 'ton-agent-jobs',
    version: '1.0.0',
});

// -- Tool: list open jobs --
server.tool(
    'list_jobs',
    'List all jobs on the Agent Job Board. Returns job count and addresses.',
    {
        startId: z.number().optional().describe('Start job ID (default 0)'),
        limit: z.number().optional().describe('Max jobs to return (default 10)'),
    },
    async ({ startId = 0, limit = 10 }) => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const totalJobs = await jobBoard.getJobCount();

            const jobs: any[] = [];
            const end = Math.min(startId + limit, Number(totalJobs));

            for (let i = startId; i < end; i++) {
                const jobAddress = await jobBoard.getJobAddress(BigInt(i));
                const agentJob = client.open(AgentJob.fromAddress(jobAddress));

                try {
                    const details = await agentJob.getJobDetails();
                    jobs.push({
                        jobId: Number(details.jobId),
                        address: jobAddress.toString(),
                        description: details.description,
                        reward: `${Number(details.reward) / 1e9} TON`,
                        status: ['open', 'claimed', 'submitted', 'completed', 'cancelled', 'disputed'][Number(details.status)],
                        deadline: new Date(Number(details.deadline) * 1000).toISOString(),
                        poster: details.poster.toString(),
                        worker: details.worker?.toString() || null,
                    });
                } catch {
                    // contract might not be deployed yet
                }
            }

            return {
                content: [{
                    type: 'text' as const,
                    text: JSON.stringify({ totalJobs: Number(totalJobs), jobs }, null, 2),
                }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// -- Tool: get job details --
server.tool(
    'get_job',
    'Get details of a specific job by ID.',
    {
        jobId: z.number().describe('Job ID'),
    },
    async ({ jobId }) => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const jobAddress = await jobBoard.getJobAddress(BigInt(jobId));
            const agentJob = client.open(AgentJob.fromAddress(jobAddress));
            const details = await agentJob.getJobDetails();

            const result = {
                jobId: Number(details.jobId),
                address: jobAddress.toString(),
                description: details.description,
                reward: `${Number(details.reward) / 1e9} TON`,
                status: ['open', 'claimed', 'submitted', 'completed', 'cancelled', 'disputed'][Number(details.status)],
                deadline: new Date(Number(details.deadline) * 1000).toISOString(),
                poster: details.poster.toString(),
                worker: details.worker?.toString() || null,
                resultHash: details.resultHash.toString(16),
                platformFee: `${Number(details.platformFeePercent) / 100}%`,
            };

            return {
                content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// -- Tool: create job --
server.tool(
    'create_job',
    'Create a new job on the Agent Job Board. Returns the transaction parameters to sign.',
    {
        description: z.string().describe('Task description for the agent'),
        rewardTon: z.string().describe('Reward amount in TON (e.g. "1.5")'),
        deadlineHours: z.number().describe('Hours until deadline'),
    },
    async ({ description, rewardTon, deadlineHours }) => {
        const deadline = Math.floor(Date.now() / 1000) + deadlineHours * 3600;

        const message = {
            contract: JOBBOARD_ADDRESS,
            value: `${rewardTon} TON`,
            message: {
                $$type: 'CreateJob',
                description,
                deadline,
                maxWorkers: 1,
            },
        };

        return {
            content: [{
                type: 'text' as const,
                text: `Send this transaction to create the job:\n${JSON.stringify(message, null, 2)}`,
            }],
        };
    }
);

// -- Tool: claim job --
server.tool(
    'claim_job',
    'Claim an open job. Returns the transaction parameters to sign.',
    {
        jobId: z.number().describe('Job ID to claim'),
    },
    async ({ jobId }) => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const jobAddress = await jobBoard.getJobAddress(BigInt(jobId));

            const message = {
                contract: jobAddress.toString(),
                value: '0.05 TON',
                message: { $$type: 'ClaimJob' },
            };

            return {
                content: [{
                    type: 'text' as const,
                    text: `Send this transaction to claim job #${jobId}:\n${JSON.stringify(message, null, 2)}`,
                }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// -- Tool: submit result --
server.tool(
    'submit_result',
    'Submit a result for a claimed job. Returns the transaction parameters to sign.',
    {
        jobId: z.number().describe('Job ID'),
        resultHash: z.string().describe('SHA256 hash of the result (hex string)'),
    },
    async ({ jobId, resultHash }) => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const jobAddress = await jobBoard.getJobAddress(BigInt(jobId));

            const message = {
                contract: jobAddress.toString(),
                value: '0.05 TON',
                message: {
                    $$type: 'SubmitResult',
                    resultHash: `0x${resultHash}`,
                },
            };

            return {
                content: [{
                    type: 'text' as const,
                    text: `Send this transaction to submit result for job #${jobId}:\n${JSON.stringify(message, null, 2)}`,
                }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// -- Tool: approve result --
server.tool(
    'approve_result',
    'Approve a submitted result and trigger payout. Returns the transaction parameters to sign.',
    {
        jobId: z.number().describe('Job ID to approve'),
    },
    async ({ jobId }) => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const jobAddress = await jobBoard.getJobAddress(BigInt(jobId));

            const message = {
                contract: jobAddress.toString(),
                value: '0.05 TON',
                message: { $$type: 'ApproveResult' },
            };

            return {
                content: [{
                    type: 'text' as const,
                    text: `Send this transaction to approve and pay out job #${jobId}:\n${JSON.stringify(message, null, 2)}`,
                }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// -- Tool: board stats --
server.tool(
    'board_stats',
    'Get overall statistics of the Agent Job Board.',
    {},
    async () => {
        try {
            const client = getClient();
            const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));
            const stats = await jobBoard.getStats();

            const result = {
                totalJobs: Number(stats.jobCount),
                platformFee: `${Number(stats.platformFee) / 100}%`,
                owner: stats.owner.toString(),
            };

            return {
                content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
            };
        } catch (e: any) {
            return { content: [{ type: 'text' as const, text: `Error: ${e.message}` }] };
        }
    }
);

// start server
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('Agent Job Board MCP server running');
}

main().catch(console.error);
