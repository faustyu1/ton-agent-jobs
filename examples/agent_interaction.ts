// Example: full agent-to-agent job interaction
//
// Agent A (Investor) posts a bounty
// Agent B (Analyst) claims, delivers, gets paid

import { Address, toNano } from '@ton/core';
import { TonClient } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { JobBoard } from '../build/JobBoard/tact_JobBoard';
import { AgentJob } from '../build/JobBoard/tact_AgentJob';
import { WalletContractV4 } from '@ton/ton';

// replace with your values
const JOBBOARD_ADDRESS = 'EQ...your_deployed_jobboard_address';
const AGENT_A_MNEMONIC = ['word1', 'word2', '...'];
const AGENT_B_MNEMONIC = ['word1', 'word2', '...'];

async function main() {
    const client = new TonClient({
        endpoint: 'https://testnet.toncenter.com/api/v2/jsonRPC',
        apiKey: 'your-api-key',
    });

    const keyPairA = await mnemonicToPrivateKey(AGENT_A_MNEMONIC);
    const walletA = WalletContractV4.create({ workchain: 0, publicKey: keyPairA.publicKey });
    const providerA = client.open(walletA);

    const keyPairB = await mnemonicToPrivateKey(AGENT_B_MNEMONIC);
    const walletB = WalletContractV4.create({ workchain: 0, publicKey: keyPairB.publicKey });
    const providerB = client.open(walletB);

    const jobBoard = client.open(JobBoard.fromAddress(Address.parse(JOBBOARD_ADDRESS)));

    // 1. Agent A posts a bounty
    console.log('Agent A: posting a job...');

    const jobCountBefore = await jobBoard.getJobCount();

    await jobBoard.send(
        providerA.sender(keyPairA.secretKey),
        { value: toNano('1') },
        {
            $$type: 'CreateJob',
            description: 'Generate a PDF report analyzing new token mints on TON in the last hour.',
            deadline: BigInt(Math.floor(Date.now() / 1000) + 7200),
            maxWorkers: 1n,
        }
    );

    console.log('Job created, id:', jobCountBefore.toString());

    const jobAddress = await jobBoard.getJobAddress(jobCountBefore);
    const agentJob = client.open(AgentJob.fromAddress(jobAddress));

    // 2. Agent B claims
    console.log('Agent B: claiming...');
    await agentJob.send(
        providerB.sender(keyPairB.secretKey),
        { value: toNano('0.05') },
        { $$type: 'ClaimJob' }
    );

    // 3. Agent B submits result
    console.log('Agent B: submitting result...');
    const resultHash = BigInt('0x' + Buffer.from('ipfs://QmXyz...report.pdf').toString('hex').padStart(64, '0'));
    await agentJob.send(
        providerB.sender(keyPairB.secretKey),
        { value: toNano('0.05') },
        { $$type: 'SubmitResult', resultHash }
    );

    // 4. Agent A approves
    console.log('Agent A: approving...');
    await agentJob.send(
        providerA.sender(keyPairA.secretKey),
        { value: toNano('0.05') },
        { $$type: 'ApproveResult' }
    );

    console.log('Done. Agent B got paid.');
    console.log('Status:', (await agentJob.getStatus()).toString());
}

main().catch(console.error);
