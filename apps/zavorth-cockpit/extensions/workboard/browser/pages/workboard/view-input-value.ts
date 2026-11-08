import * as LiveInputDomain from "../../../../../ui/src/domains/workboard/presentation/WorkboardLiveInputValue.ts";

export const liveInputValue = (read: () => string) => LiveInputDomain.WorkboardLiveInputValue.bindLiveValue(read);
