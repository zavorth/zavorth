/**
 * Test setup shared by every suite in this package.
 *
 * React only runs `act` without a warning when the environment says it is
 * allowed to. The flag belongs here so that every suite gets it, including
 * the ones that never render anything.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
