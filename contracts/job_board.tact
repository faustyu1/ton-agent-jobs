// JobBoard - master contract (factory + registry)
// Deploys AgentJob child contracts for each bounty

import "./messages";
import "./agent_job";

contract JobBoard {
    owner: Address;
    jobCount: Int as uint64;
    platformFee: Int as uint16;       // basis points, 250 = 2.5%

    init() {
        self.owner = sender();
        self.jobCount = 0;
        self.platformFee = 250;
    }

    // create a new job, TON sent with this message becomes the escrow
    receive(msg: CreateJob) {
        let ctx: Context = context();
        let reward: Int = ctx.value;

        require(reward >= ton("0.1"), "Minimum reward is 0.1 TON");
        require(msg.deadline > now(), "Deadline must be in the future");

        let jobId: Int = self.jobCount;
        self.jobCount = self.jobCount + 1;

        let jobInit: StateInit = initOf AgentJob(myAddress(), jobId);

        send(SendParameters{
            to: contractAddress(jobInit),
            value: 0,
            mode: SendRemainingValue,
            code: jobInit.code,
            data: jobInit.data,
            body: InitJob{
                jobId: jobId,
                poster: sender(),
                description: msg.description,
                reward: reward,
                deadline: msg.deadline,
                platformFeePercent: self.platformFee,
                parent: myAddress()
            }.toCell()
        });
    }

    receive(msg: UpdateFee) {
        require(sender() == self.owner, "Only owner can update fee");
        require(msg.newFee <= 1000, "Fee cannot exceed 10%");
        self.platformFee = msg.newFee;
    }

    receive("withdraw") {
        require(sender() == self.owner, "Only owner can withdraw");
        send(SendParameters{
            to: self.owner,
            value: 0,
            mode: SendRemainingBalance | SendIgnoreErrors,
            body: "Fee withdrawal".asComment()
        });
    }

    // accept incoming TON (fees from child contracts)
    receive() {}
    receive(comment: String) {}

    // getters

    get fun jobAddress(jobId: Int): Address {
        let jobInit: StateInit = initOf AgentJob(myAddress(), jobId);
        return contractAddress(jobInit);
    }

    get fun jobCount(): Int {
        return self.jobCount;
    }

    get fun platformFee(): Int {
        return self.platformFee;
    }

    get fun owner(): Address {
        return self.owner;
    }

    get fun stats(): BoardStats {
        return BoardStats{
            jobCount: self.jobCount,
            platformFee: self.platformFee,
            owner: self.owner
        };
    }
}
