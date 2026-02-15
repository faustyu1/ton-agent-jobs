import { CompilerConfig } from '@ton/blueprint';

export const compile: CompilerConfig = {
    lang: 'tact',
    target: 'contracts/job_board.tact',
    options: {
        debug: true,
    },
};
