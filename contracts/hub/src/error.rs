use soroban_sdk::contracterror;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    /// The pot is below `min_pot` for this opening time.
    PotTooSmall = 1,
    /// The duration is outside `MIN_DURATION..=MAX_DURATION`.
    BadDuration = 2,
    /// Every open level slot is taken; settle a finished level first.
    TooManyOpenLevels = 3,
    /// The level could not replay these inputs.
    ReplayFailed = 4,
    /// The run is valid but does not reach the goal.
    NotCleared = 5,
    /// This hub did not create that level.
    UnknownLevel = 6,
    /// Too late to commit; only reveals are accepted now.
    CommitsClosed = 7,
    /// The creator's own clear is the time to beat.
    CreatorCannotCompete = 8,
    /// The deadline has passed.
    DeadlinePassed = 9,
    /// The player has no commitment on this level.
    NoCommitment = 10,
    /// A run can be revealed from the ledger after its commitment.
    RevealTooSoon = 11,
    /// The run and salt do not match the commitment.
    CommitmentMismatch = 12,
    /// The run does not beat the standing record.
    NotFaster = 13,
    /// The bounty can be settled only after its deadline.
    StillOpen = 14,
    /// The pot has already been paid.
    AlreadySettled = 15,
    /// There is no proposed engine.
    NoPendingEngine = 16,
    /// The proposed engine cannot be activated yet.
    TimelockActive = 17,
    /// The proposed engine changes an open level or its record.
    EngineBreaksRecord = 18,
    /// The open levels' opening records together would take too long to replay
    /// in one upgrade; publish a shorter clear or settle a finished level.
    TooManyOpenTicks = 19,
    /// A level no longer takes its code from the hub's engine tag.
    LevelDetached = 20,
    /// The hub was created with limits or a timelock out of range.
    BadConfig = 21,
}
