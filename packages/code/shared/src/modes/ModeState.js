export function modeView(spec) {
    return {
        id: spec.id,
        name: spec.name,
        description: spec.description,
        source: spec.source,
        version: spec.version,
        status: spec.status,
        ui: spec.ui ? { color: spec.ui.color, icon: spec.ui.icon } : undefined,
    };
}
export const MODE_SWITCH_ERROR_CODES = {
    approvalTimeout: 'APPROVAL_TIMEOUT',
    transitionNotAllowed: 'TRANSITION_NOT_ALLOWED',
};
//# sourceMappingURL=ModeState.js.map