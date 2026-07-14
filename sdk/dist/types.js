/**
 * AgentTrust Protocol — Common types
 */
export var EntityType;
(function (EntityType) {
    EntityType[EntityType["NONE"] = 0] = "NONE";
    EntityType[EntityType["AGENT"] = 1] = "AGENT";
    EntityType[EntityType["OPERATOR"] = 2] = "OPERATOR";
    EntityType[EntityType["SERVICE"] = 3] = "SERVICE";
})(EntityType || (EntityType = {}));
export var EscrowState;
(function (EscrowState) {
    EscrowState[EscrowState["NONE"] = 0] = "NONE";
    EscrowState[EscrowState["OPEN"] = 1] = "OPEN";
    EscrowState[EscrowState["DELIVERED"] = 2] = "DELIVERED";
    EscrowState[EscrowState["COMPLETED"] = 3] = "COMPLETED";
    EscrowState[EscrowState["REFUNDED"] = 4] = "REFUNDED";
    EscrowState[EscrowState["DISPUTED"] = 5] = "DISPUTED";
    EscrowState[EscrowState["RESOLVED"] = 6] = "RESOLVED";
})(EscrowState || (EscrowState = {}));
//# sourceMappingURL=types.js.map