// Message definitions for the Agent Job Board protocol

// -- JobBoard messages --

message CreateJob {
    description: String;
    deadline: Int as uint64;
    maxWorkers: Int as uint8;
}

message UpdateFee {
    newFee: Int as uint16;
}

message JobCreated {
    jobId: Int as uint64;
    poster: Address;
}

// -- AgentJob messages --

message ClaimJob {}

message SubmitResult {
    resultHash: Int as uint256;
}

message ApproveResult {}

message RejectResult {
    reason: String;
}

message Cancel {}

message ForceComplete {}

message Refund {}

// Signal from parent to initialize child
message InitJob {
    jobId: Int as uint64;
    poster: Address;
    description: String;
    reward: Int as coins;
    deadline: Int as uint64;
    platformFeePercent: Int as uint16;
    parent: Address;
}

// -- Structs --

struct JobDetails {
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
}

struct BoardStats {
    jobCount: Int as uint64;
    platformFee: Int as uint16;
    owner: Address;
}
