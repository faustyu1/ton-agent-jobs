// Job discovery - scans deployed AgentJob contracts and returns open jobs

import { Address } from '@ton/core';
import { TonClient } from '@ton/ton';
import { JobBoard } from '../build/JobBoard/tact_JobBoard';
import { AgentJob } from '../build/JobBoard/tact_AgentJob';
import { decodeTask, TaskSchema } from '../sdk/src/schema';

interface DiscoveredJob {
    jobId: number;
    address: string;
    description: string;
    parsedTask: TaskSchema | null;
    reward: string;
    status: string;
    deadline: string;
    poster: string;
    worker: string | null;
}

const STATUS_NAMES = ['open', 'claimed', 'submitted', 'completed', 'cancelled', 'disputed'];

async function discoverJobs(
    endpoint: string,
    boardAddress: string,
    options?: { statusFilter?: number; tagFilter?: string }
): Promise<DiscoveredJob[]> {
    const client = new TonClient({ endpoint });
    const jobBoard = client.open(JobBoard.fromAddress(Address.parse(boardAddress)));

    const totalJobs = await jobBoard.getJobCount();
    console.log(`Found ${totalJobs} total jobs on the board`);

    const jobs: DiscoveredJob[] = [];

    for (let i = 0; i < Number(totalJobs); i++) {
        try {
            const jobAddress = await jobBoard.getJobAddress(BigInt(i));
            const agentJob = client.open(AgentJob.fromAddress(jobAddress));
            const details = await agentJob.getJobDetails();

            // filter by status if specified
            if (options?.statusFilter !== undefined && Number(details.status) !== options.statusFilter) {
                continue;
            }

            const parsedTask = decodeTask(details.description);

            // filter by tag if specified
            if (options?.tagFilter && parsedTask?.tags && !parsedTask.tags.includes(options.tagFilter)) {
                continue;
            }

            jobs.push({
                jobId: i,
                address: jobAddress.toString(),
                description: details.description,
                parsedTask,
                reward: `${Number(details.reward) / 1e9} TON`,
                status: STATUS_NAMES[Number(details.status)] || 'unknown',
                deadline: new Date(Number(details.deadline) * 1000).toISOString(),
                poster: details.poster.toString(),
                worker: details.worker?.toString() || null,
            });
        } catch {
            // contract not deployed or unreadable
        }
    }

    return jobs;
}

// CLI usage
async function main() {
    const boardAddress = process.argv[2];
    const endpoint = process.argv[3] || 'https://testnet.toncenter.com/api/v2/jsonRPC';

    if (!boardAddress) {
        console.log('Usage: npx ts-node scripts/discoverJobs.ts <BOARD_ADDRESS> [ENDPOINT]');
        console.log('');
        console.log('Options:');
        console.log('  BOARD_ADDRESS  Address of the deployed JobBoard contract');
        console.log('  ENDPOINT       TON RPC endpoint (default: testnet)');
        process.exit(1);
    }

    console.log('Scanning for jobs...');
    console.log(`Board: ${boardAddress}`);
    console.log(`Endpoint: ${endpoint}`);
    console.log('');

    const openJobs = await discoverJobs(endpoint, boardAddress, { statusFilter: 0 });

    if (openJobs.length === 0) {
        console.log('No open jobs found.');
        return;
    }

    console.log(`Found ${openJobs.length} open jobs:\n`);

    for (const job of openJobs) {
        console.log(`--- Job #${job.jobId} ---`);
        console.log(`  Address:  ${job.address}`);
        console.log(`  Reward:   ${job.reward}`);
        console.log(`  Deadline: ${job.deadline}`);
        console.log(`  Poster:   ${job.poster}`);
        if (job.parsedTask) {
            console.log(`  Type:     ${job.parsedTask.type}`);
            console.log(`  Tags:     ${job.parsedTask.tags?.join(', ') || 'none'}`);
            console.log(`  Output:   ${job.parsedTask.output.format}`);
        } else {
            console.log(`  Desc:     ${job.description}`);
        }
        console.log('');
    }
}

main().catch(console.error);
