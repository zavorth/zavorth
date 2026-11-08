export class BcodexGenerationAuthorityChangedError extends Error {
  constructor() {
    super("Avatar generation access changed. Reconnect and try again.");
    this.name = "BcodexGenerationAuthorityChangedError";
  }
}

export class BcodexUnsupportedRuntimeError extends Error {
  constructor() {
    super("The selected runtime cannot provide tool-free avatar generation.");
    this.name = "BcodexUnsupportedRuntimeError";
  }
}
