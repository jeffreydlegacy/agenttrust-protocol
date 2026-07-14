import {
  EntityRegistered,
  StakeIncreased,
  StakeWithdrawn,
  EntityEndorsed,
  EndorsementRevoked,
  TransactionRecorded,
  EntitySlashed,
  EntityFrozen,
  EntityUnfrozen,
  MetadataUpdated,
} from "../generated/ReputationRegistry/ReputationRegistry";
import { Entity, Endorsement } from "../generated/schema";

const TYPE_NAMES = ["NONE", "AGENT", "OPERATOR", "SERVICE"];

function getOrCreateEntity(address: string): Entity {
  let entity = Entity.load(address as Bytes);
  if (!entity) {
    entity = new Entity(address as Bytes);
    entity.entityType = 0;
    entity.typeName = "NONE";
    entity.metadataHash = Bytes.empty();
    entity.stake = BigInt.zero();
    entity.totalTransactions = BigInt.zero();
    entity.successfulTxs = BigInt.zero();
    entity.slashCount = BigInt.zero();
    entity.registeredAt = BigInt.zero();
    entity.lastActiveAt = BigInt.zero();
    entity.isFrozen = false;
    entity.endorsementCount = BigInt.zero();
    entity.score = BigInt.zero();
    entity.normalizedScore = BigInt.zero();
  }
  return entity;
}

export function handleEntityRegistered(event: EntityRegistered): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.entityType = event.params.entityType;
  entity.typeName = TYPE_NAMES[event.params.entityType] || "UNKNOWN";
  entity.metadataHash = event.params.metadataHash;
  entity.stake = event.params.stake;
  entity.registeredAt = event.block.timestamp;
  entity.lastActiveAt = event.block.timestamp;
  entity.save();
}

export function handleStakeIncreased(event: StakeIncreased): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.stake = event.params.totalStake;
  entity.save();
}

export function handleStakeWithdrawn(event: StakeWithdrawn): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.stake = event.params.totalStake;
  entity.save();
}

export function handleEntityEndorsed(event: EntityEndorsed): void {
  let target = getOrCreateEntity(event.params.target.toHexString());
  target.endorsementCount = target.endorsementCount.plus(BigInt.fromI32(1));
  target.save();

  let endorsement = new Endorsement(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  );
  endorsement.endorser = event.params.endorser.toHexString();
  endorsement.target = event.params.target.toHexString();
  endorsement.stakeLocked = event.params.stakeLocked;
  endorsement.timestamp = event.block.timestamp;
  endorsement.save();
}

export function handleEndorsementRevoked(event: EndorsementRevoked): void {
  let target = getOrCreateEntity(event.params.target.toHexString());
  if (target.endorsementCount.gt(BigInt.zero())) {
    target.endorsementCount = target.endorsementCount.minus(BigInt.fromI32(1));
  }
  target.save();
}

export function handleTransactionRecorded(event: TransactionRecorded): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.totalTransactions = event.params.totalTxs;
  entity.successfulTxs = event.params.successfulTxs;
  entity.lastActiveAt = event.block.timestamp;
  entity.save();
}

export function handleEntitySlashed(event: EntitySlashed): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.slashCount = event.params.slashCount;
  entity.save();
}

export function handleEntityFrozen(event: EntityFrozen): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.isFrozen = true;
  entity.save();
}

export function handleEntityUnfrozen(event: EntityUnfrozen): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.isFrozen = false;
  entity.save();
}

export function handleMetadataUpdated(event: MetadataUpdated): void {
  let entity = getOrCreateEntity(event.params.entity.toHexString());
  entity.metadataHash = event.params.newMetadataHash;
  entity.save();
}