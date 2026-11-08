import SwiftUI

extension ZavorthChatComposer {
    var thinkingPicker: some View {
        Picker(selection: Binding(
            get: { self.viewModel.thinkingSelectionID },
            set: { next in self.viewModel.selectThinkingLevel(next) }))
        {
            Text(String(localized: "Default (inherited)"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag(ZavorthChatViewModel.inheritedThinkingSelectionID)
            ForEach(self.viewModel.thinkingLevelOptions) { option in
                Text(String(
                    format: String(localized: "%@ (override)"),
                    option.label))
                    .font(ZavorthChatTypography.captionSemiBold)
                    .tag(option.id)
            }
        } label: {
            Text("Thinking")
                .font(ZavorthChatTypography.captionSemiBold)
        }
        .pickerStyle(.menu)
        .controlSize(.small)
        .frame(maxWidth: 140, alignment: .leading)
        .disabled(self.viewModel.isUpdatingSessionSettings)
    }

    var verbosityPicker: some View {
        Picker(selection: Binding(
            get: { self.viewModel.verboseLevel },
            set: { self.viewModel.selectVerboseLevel($0) }))
        {
            Text(String(localized: "Default (inherited)"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag(ZavorthChatViewModel.inheritedThinkingSelectionID)
            Text(String(localized: "Off"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag("off")
            Text(String(localized: "On"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag("on")
            Text(String(localized: "Full"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag("full")
        } label: {
            Text(String(localized: "Verbosity"))
                .font(ZavorthChatTypography.captionSemiBold)
        }
        .pickerStyle(.menu)
        .controlSize(.small)
        .help(String(localized: "Verbosity"))
        .disabled(self.viewModel.isUpdatingSessionSettings)
    }

    var fastModeToggle: some View {
        Picker(selection: Binding(
            get: { self.viewModel.fastModeSelectionID },
            set: { self.viewModel.selectFastMode($0) }))
        {
            Text(String(localized: "Default (inherited)"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag(ZavorthChatViewModel.inheritedThinkingSelectionID)
            Text(String(localized: "On"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag("on")
                .disabled(!self.viewModel.selectedModelSupportsFastMode)
            Text(String(localized: "Off"))
                .font(ZavorthChatTypography.captionSemiBold)
                .tag("off")
                .disabled(!self.viewModel.selectedModelSupportsFastMode)
        } label: {
            Label(String(localized: "Fast"), systemImage: "bolt.fill")
                .font(ZavorthChatTypography.captionSemiBold)
        }
        .pickerStyle(.menu)
        .controlSize(.small)
        .help(String(localized: "Fast responses"))
        .disabled(self.viewModel.isUpdatingSessionSettings)
    }

    var modelPicker: some View {
        // Sections come from an O(n) recompute over the catalog; bind once per body eval.
        let sections = self.viewModel.modelPickerSections
        return Menu {
            if self.viewModel.canSelectDefaultModel {
                self.modelMenuOption(
                    self.viewModel.defaultModelLabel,
                    selectionID: ZavorthChatViewModel.defaultModelSelectionID)
            }
            if !sections.pinned.isEmpty {
                Section {
                    self.modelOptions(sections.pinned)
                } header: {
                    Text("Pinned")
                        .font(ZavorthChatTypography.captionSemiBold)
                }
            }
            if !sections.recent.isEmpty {
                Section {
                    self.modelOptions(sections.recent)
                } header: {
                    Text("Recent")
                        .font(ZavorthChatTypography.captionSemiBold)
                }
            }
            ForEach(sections.providers) { provider in
                Section {
                    self.modelOptions(provider.models)
                } header: {
                    HStack(spacing: 4) {
                        Text(provider.displayName)
                        if provider.isDefaultProvider {
                            Text(String(localized: "Default"))
                                .font(ZavorthChatTypography.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        } label: {
            Text(self.viewModel.modelSelectionID == ZavorthChatViewModel.defaultModelSelectionID
                ? self.viewModel.defaultModelLabel : self.viewModel.canonicalModelSelectionID)
                .font(ZavorthChatTypography.captionSemiBold)
        }
        .accessibilityLabel("Model")
        .controlSize(.small)
        .frame(maxWidth: 240, alignment: .leading)
        .help("Model")
        .disabled(self.viewModel.isUpdatingSessionSettings)
    }

    func modelOptions(_ models: [ZavorthChatModelChoice], showsDefaultBadge: Bool = true) -> some View {
        ForEach(models) { model in
            let unavailable = self.viewModel.modelUnavailableDescription(model)
            let defaultBadge = showsDefaultBadge && self.viewModel.isDefaultModel(model)
                ? String(localized: "Default") : nil
            self.modelMenuOption(
                [model.displayLabel, model.capabilityDescription, unavailable, defaultBadge].compactMap(\.self)
                    .filter { !$0.isEmpty }.joined(separator: " — "),
                selectionID: model.selectionID)
                .disabled(unavailable != nil)
                .accessibilityHint(unavailable ?? "")
        }
    }

    func modelMenuOption(_ title: String, selectionID: String) -> some View {
        let selected = self.viewModel.canonicalModelSelectionID == selectionID
        return Button {
            self.viewModel.selectModel(selectionID)
        } label: {
            if selected {
                Label {
                    Text(verbatim: title)
                } icon: {
                    Image(systemName: "checkmark")
                }
            } else {
                Text(verbatim: title)
            }
        }
        .font(ZavorthChatTypography.captionSemiBold)
        .accessibilityLabel(title)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    var modelPinButton: some View {
        Button {
            self.viewModel.toggleSelectedModelPinned()
        } label: {
            Image(systemName: self.viewModel.isSelectedModelPinned ? "star.fill" : "star")
                .font(.system(size: 12, weight: .semibold))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(self.viewModel.isSelectedModelPinned ? "Unpin model" : "Pin model")
    }

    var sessionPicker: some View {
        Picker(selection: Binding(
            get: { self.viewModel.sessionKey },
            set: { next in self.viewModel.switchSession(to: next) }))
        {
            ForEach(self.viewModel.sessionChoices, id: \.key) { session in
                Text(session.displayName ?? session.key)
                    .font(ZavorthChatTypography.mono(size: 12, relativeTo: .caption))
                    .tag(session.key)
            }
        } label: {
            Text("Thread")
                .font(ZavorthChatTypography.captionSemiBold)
        }
        .labelsHidden()
        .pickerStyle(.menu)
        .controlSize(.small)
        .frame(maxWidth: 160, alignment: .leading)
        .help("Thread")
    }

    var branchMenu: some View {
        Menu {
            ForEach(self.viewModel.sessionBranches) { branch in
                Button {
                    guard !branch.active else { return }
                    Task { await self.viewModel.switchToBranch(branch.leafEntryId) }
                } label: {
                    HStack(spacing: 6) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(self.branchTitle(branch))
                                .font(ZavorthChatTypography.captionSemiBold)
                            Text(self.branchMetadata(branch))
                                .font(ZavorthChatTypography.caption)
                                .foregroundStyle(.secondary)
                        }
                        if branch.active {
                            Image(systemName: "checkmark")
                        }
                    }
                }
                .disabled(branch.active)
            }
            .task {
                await self.viewModel.refreshSessionBranches()
            }
        } label: {
            Image(systemName: "arrow.triangle.branch")
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
        .help("Branches")
        .accessibilityLabel("Branches")
        .disabled(!self.viewModel.canSwitchSessionBranch)
    }

    private func branchTitle(_ branch: ZavorthChatSessionBranch) -> String {
        let headline = branch.headline.trimmingCharacters(in: .whitespacesAndNewlines)
        return headline.isEmpty ? String(localized: "Untitled branch") : headline
    }

    private func branchMetadata(_ branch: ZavorthChatSessionBranch) -> String {
        var parts = [Self.branchMessageCount(branch.messageCount)]
        if let updatedAt = branch.updatedAt,
           let date = try? Date(updatedAt, strategy: .iso8601)
        {
            parts.append(date.formatted(.relative(presentation: .named, unitsStyle: .abbreviated)))
        }
        return parts.joined(separator: " · ")
    }

    static func branchMessageCount(_ count: Int) -> String {
        String(AttributedString(localized: "^[\(count) message](inflect: true)").characters)
    }
}
