// AgentJob - individual job contract with escrow
// Each job is deployed by JobBoard as a separate child contract

import "./messages";

const STATUS_OPEN: Int = 0;
const STATUS_CLAIMED: Int = 1;
const STATUS_SUBMITTED: Int = 2;
const STATUS_COMPLETED: Int = 3;
const STATUS_CANCELLED: Int = 4;
const STATUS_DISPUTED: Int = 5;

const APPROVAL_TIMEOUT: Int = 86400;   // 24h for poster to respond
const REFUND_TIMEOUT: Int = 172800;     // 48h for refund if no submission

contract AgentJob {
    parent: Address;
    jobId: Int as uint64;
    poster: Address;
    description: String;
    reward: Int as coins;
    deadline: Int as uint64;
    status: Int as uint8;
    worker: Address?;
    resultHash: Int as uint256;
    createdAt: Int as uint64;
    platformFeePercent: Int as uint16;

    init(parent: Address, jobId: Int) {
        self.parent = parent;
        self.jobId = jobId;
        self.poster = parent;
        self.description = "";
        self.reward = 0;
        self.deadline = 0;
        self.status = STATUS_OPEN;
        self.worker = null;
        self.resultHash = 0;
        self.createdAt = 0;
        self.platformFeePercent = 0;
    }

    // init from parent after deploy
    receive(msg: InitJob) {
        require(sender() == self.parent, "Only parent can initialize");
        require(self.createdAt == 0, "Already initialized");

        self.poster = msg.poster;
        self.description = msg.description;
        self.reward = msg.reward;
        self.deadline = msg.deadline;
        self.platformFeePercent = msg.platformFeePercent;
        self.createdAt = now();
        self.status = STATUS_OPEN;
    }

    receive(msg: ClaimJob) {
        require(self.status == STATUS_OPEN, "Job is not open");
        require(now() < self.deadline, "Job deadline has passed");
        require(sender() != self.poster, "Poster cannot claim own job");

        self.worker = sender();
        self.status = STATUS_CLAIMED;
    }

    receive(msg: SubmitResult) {
        require(self.status == STATUS_CLAIMED || self.status == STATUS_DISPUTED, "Job must be claimed or disputed");
        require(sender() == self.worker, "Only assigned worker can submit");

        self.resultHash = msg.resultHash;
        self.status = STATUS_SUBMITTED;
    }

    receive(msg: ApproveResult) {
        require(self.status == STATUS_SUBMITTED, "No result to approve");
        require(sender() == self.poster, "Only poster can approve");

        self.status = STATUS_COMPLETED;
        self._payout();
    }

    receive(msg: RejectResult) {
        require(self.status == STATUS_SUBMITTED, "No result to reject");
        require(sender() == self.poster, "Only poster can reject");

        self.status = STATUS_DISPUTED;
        self.resultHash = 0;
    }

    receive(msg: Cancel) {
        require(sender() == self.poster, "Only poster can cancel");
        require(self.status == STATUS_OPEN, "Can only cancel open jobs");

        self.status = STATUS_CANCELLED;
        self._refundPoster();
    }

    // worker can force-complete if poster doesn't respond after deadline
    receive(msg: ForceComplete) {
        require(self.status == STATUS_SUBMITTED, "Result must be submitted");
        require(sender() == self.worker, "Only worker can force complete");
        require(now() > self.deadline + APPROVAL_TIMEOUT, "Approval timeout not reached");

        self.status = STATUS_COMPLETED;
        self._payout();
    }

    // poster can reclaim funds if no one delivers
    receive(msg: Refund) {
        require(sender() == self.poster, "Only poster can request refund");
        require(
            self.status == STATUS_OPEN ||
            (self.status == STATUS_CLAIMED && now() > self.deadline + REFUND_TIMEOUT),
            "Refund conditions not met"
        );

        self.status = STATUS_CANCELLED;
        self._refundPoster();
    }

    fun _payout() {
        let worker: Address = self.worker!!;
        let fee: Int = self.reward * self.platformFeePercent / 10000;
        let payout: Int = self.reward - fee;

        send(SendParameters{
            to: worker,
            value: payout,
            mode: SendIgnoreErrors,
            body: "Job completed! Payment from Agent Job Board".asComment()
        });

        if (fee > 0) {
            send(SendParameters{
                to: self.parent,
                value: fee,
                mode: SendIgnoreErrors,
                body: "Platform fee".asComment()
            });
        }
    }

    fun _refundPoster() {
        send(SendParameters{
            to: self.poster,
            value: 0,
            mode: SendRemainingBalance | SendIgnoreErrors,
            body: "Job cancelled - refund".asComment()
        });
    }

    // getters

    get fun jobDetails(): JobDetails {
        return JobDetails{
            jobId: self.jobId,
            poster: self.poster,
            description: self.description,
            reward: self.reward,
            deadline: self.deadline,
            status: self.status,
            worker: self.worker,
            resultHash: self.resultHash,
            createdAt: self.createdAt,
            platformFeePercent: self.platformFeePercent
        };
    }

    get fun status(): Int {
        return self.status;
    }

    get fun worker(): Address? {
        return self.worker;
    }

    get fun reward(): Int {
        return self.reward;
    }

    get fun poster(): Address {
        return self.poster;
    }

    get fun jobId(): Int {
        return self.jobId;
    }
}
