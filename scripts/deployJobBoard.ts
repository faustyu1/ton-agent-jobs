import { toNano } from '@ton/core';
import { JobBoard } from '../build/JobBoard/tact_JobBoard';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const jobBoard = provider.open(await JobBoard.fromInit());

    await jobBoard.send(
        provider.sender(),
        { value: toNano('0.5') },
        {
            $$type: 'CreateJob',
            description: 'Protocol initialization job',
            deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
            maxWorkers: 1n,
        }
    );

    await provider.waitForDeploy(jobBoard.address);

    console.log('JobBoard deployed at:', jobBoard.address.toString());
    console.log('Job count:', (await jobBoard.getJobCount()).toString());
    console.log('Platform fee:', (await jobBoard.getPlatformFee()).toString(), 'bps');
}
