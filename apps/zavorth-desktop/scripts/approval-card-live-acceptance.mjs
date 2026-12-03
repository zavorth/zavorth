import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ACTION = 'conversation.send';

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function waitForText(locator, expected, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let actual = '';
  while (Date.now() < deadline) {
    actual = (await locator.textContent()) ?? '';
    if (actual.includes(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${JSON.stringify(expected)}; received ${JSON.stringify(actual)}`);
}

async function waitForStatusFocus(mainPage, approvalId) {
  const testId = `approval-status-${approvalId}`;
  await mainPage.waitForFunction(
    (expected) => document.activeElement?.getAttribute('data-testid') === expected,
    testId,
    { timeout: 15000 },
  );
}

async function activateConversation(mainPage, name) {
  const button = mainPage
    .locator('[data-testid="conversation-list"] button')
    .filter({ hasText: `# ${name}` })
    .first();
  await button.waitFor({ state: 'visible', timeout: 15000 });
  await button.click();
}

async function captureCard(mainPage, approvalId, evidenceDir, fileName) {
  const card = mainPage.locator(`[data-testid="approval-card-${approvalId}"]`);
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: path.join(evidenceDir, fileName) });
}

async function decideWithKeyboard(mainPage, approvalId, expectedStatus) {
  const approve = mainPage
    .locator(`[data-testid="approval-native-actions-${approvalId}"]`)
    .getByRole('button', { name: 'Approve', exact: true });
  await approve.focus();
  await approve.press('Enter');
  const status = mainPage.locator(`[data-testid="approval-status-${approvalId}"]`);
  await waitForText(status, expectedStatus);
  await waitForStatusFocus(mainPage, approvalId);
}

async function selectLocale(mainPage, locale) {
  await mainPage.locator('[data-testid="titlebar-settings"]').click();
  const localeTrigger = mainPage.locator('[data-testid="settings-locale-card"]');
  await localeTrigger.waitFor({ state: 'visible', timeout: 15000 });
  await localeTrigger.click();
  const option = mainPage.locator(`[data-testid="settings-locale-${locale}"]`);
  await option.locator('..').scrollIntoViewIfNeeded();
  await option.locator('..').click();
  assert.equal(await option.isChecked(), true, `Locale ${locale} must be selected through its visible label`);
  await mainPage.keyboard.press('Escape');
  await mainPage.locator('[data-testid="settings-modal-close"]').waitFor({
    state: 'hidden',
    timeout: 15000,
  });
}

export async function prepareApprovalCardScenarios(host, openAuthenticatedGatewayWs) {
  const client = await openAuthenticatedGatewayWs(host, { query: { replay: 'none' } });
  try {
    const createConversation = async (name) => {
      const group = await client.rpc('sessions.groups.create', {
        name,
        sessionIds: [],
        routing: 'everyone',
      });
      await client.rpc('conversation.create', {
        id: group.id,
        name,
        visibility: 'public',
      });
      return group.id;
    };

    const mainConversationName = 'live-approval-states';
    const degradedConversationName = 'live-approval-degraded';
    const mainConversationId = await createConversation(mainConversationName);
    const degradedConversationId = await createConversation(degradedConversationName);
    const request = (conversationId, body, executionOutcome) => host.requestApproval(
      conversationId,
      ACTION,
      { conversationId, body },
      executionOutcome,
    );

    const pending = request(mainConversationId, 'Pending live acceptance action');
    const decided = request(mainConversationId, 'Approved live acceptance action');
    const failed = request(mainConversationId, 'Failed live acceptance action', 'failed');
    const uncertain = request(mainConversationId, 'Uncertain live acceptance action', 'unknown');
    const degraded = request(degradedConversationId, 'Degraded live acceptance action');

    return {
      mainConversationId,
      mainConversationName,
      degradedConversationId,
      degradedConversationName,
      pendingId: pending.id,
      decidedId: decided.id,
      failedId: failed.id,
      uncertainId: uncertain.id,
      degradedId: degraded.id,
    };
  } finally {
    client.close();
  }
}

export function collectApprovalCardDiagnostics(mainPage) {
  const consoleEntries = [];
  const pageErrors = [];
  mainPage.on('console', (message) => {
    consoleEntries.push({ type: message.type(), text: message.text() });
  });
  mainPage.on('pageerror', (error) => {
    pageErrors.push(error instanceof Error ? error.message : String(error));
  });
  return { consoleEntries, pageErrors };
}

async function pauseForNvda(mainPage, scenarios, evidenceDir) {
  const readyFile = process.env.ZAVORTH_APPROVAL_READY_FILE?.trim();
  const releaseFile = process.env.ZAVORTH_APPROVAL_RELEASE_FILE?.trim();
  assert.ok(readyFile, 'ZAVORTH_APPROVAL_READY_FILE is required with --hold-for-nvda');
  assert.ok(releaseFile, 'ZAVORTH_APPROVAL_RELEASE_FILE is required with --hold-for-nvda');

  await selectLocale(mainPage, 'en');
  await waitForText(
    mainPage.locator(`[data-testid="approval-status-${scenarios.pendingId}"]`),
    'Pending decision',
  );
  const approve = mainPage
    .locator(`[data-testid="approval-native-actions-${scenarios.pendingId}"]`)
    .getByRole('button', { name: 'Approve', exact: true });
  await mainPage.evaluate(async () => {
    for (const id of ['surface-intro', 'surface-quick-entry']) {
      await window.zavorthDesktop.ipcInvoke('surface:hide', { id });
    }
  });
  await mainPage.bringToFront();
  await approve.focus();
  const osFocus = await approve.evaluate((element) => ({
    documentHasFocus: document.hasFocus(),
    approveHasFocus: element === document.activeElement,
  }));
  assert.deepEqual(
    osFocus,
    { documentHasFocus: true, approveHasFocus: true },
    'NVDA input requires OS focus on the main document and DOM focus on Approve',
  );
  writeJson(readyFile, {
    approvalId: scenarios.pendingId,
    focusedRole: 'button',
    focusedName: 'Approve',
    ...osFocus,
    statusTestId: `approval-status-${scenarios.pendingId}`,
    evidenceDir,
  });
  console.error('[verify-f3] NVDA hold ready; waiting for the release file');

  const deadline = Date.now() + 300000;
  while (!fs.existsSync(releaseFile)) {
    if (Date.now() >= deadline) {
      throw new Error('Timed out waiting for the NVDA release file');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export async function verifyApprovalCardStates(
  mainPage,
  host,
  scenarios,
  evidenceDir,
  diagnostics,
  { holdForNvda = false } = {},
) {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const { consoleEntries, pageErrors } = diagnostics;

  let cdp = null;
  try {
    await mainPage.bringToFront();
    await mainPage.locator('[data-testid="workspace-conversations-toggle"]').click();
    await activateConversation(mainPage, scenarios.mainConversationName);

    const pendingCard = mainPage.locator(`[data-testid="approval-card-${scenarios.pendingId}"]`);
    await pendingCard.waitFor({ state: 'visible', timeout: 20000 });
    await selectLocale(mainPage, 'en');
    assert.equal(await pendingCard.locator('h4').textContent(), 'Approval required');
    assert.doesNotMatch(await pendingCard.getAttribute('aria-label'), /conversation\.send/);
    await waitForText(
      mainPage.locator(`[data-testid="approval-status-${scenarios.pendingId}"]`),
      'Pending decision',
    );
    await captureCard(mainPage, scenarios.pendingId, evidenceDir, '01-pending-en.png');

    const decidedApprove = mainPage
      .locator(`[data-testid="approval-native-actions-${scenarios.decidedId}"]`)
      .getByRole('button', { name: 'Approve', exact: true });
    const decidedReject = mainPage
      .locator(`[data-testid="approval-native-actions-${scenarios.decidedId}"]`)
      .getByRole('button', { name: 'Reject', exact: true });
    await decidedApprove.focus();
    await decidedApprove.press('Tab');
    assert.equal(
      await decidedReject.evaluate((element) => element === document.activeElement),
      true,
      'Tab must move focus from Approve to Reject',
    );
    await decidedReject.press('Shift+Tab');
    assert.equal(
      await decidedApprove.evaluate((element) => element === document.activeElement),
      true,
      'Shift+Tab must return focus to Approve',
    );
    await decidedApprove.press('Enter');
    await waitForText(
      mainPage.locator(`[data-testid="approval-status-${scenarios.decidedId}"]`),
      'Done',
    );
    await waitForStatusFocus(mainPage, scenarios.decidedId);
    await captureCard(mainPage, scenarios.decidedId, evidenceDir, '02-decided-en.png');

    await decideWithKeyboard(mainPage, scenarios.failedId, 'Execution failed');
    await waitForText(
      mainPage.locator(`[data-testid="approval-execution-warning-${scenarios.failedId}"]`),
      'Approved — execution failed',
    );
    await captureCard(mainPage, scenarios.failedId, evidenceDir, '03-failed-en.png');

    await decideWithKeyboard(mainPage, scenarios.uncertainId, 'Execution outcome unconfirmed');
    await waitForText(
      mainPage.locator(`[data-testid="approval-execution-warning-${scenarios.uncertainId}"]`),
      'verify before retrying',
    );
    await captureCard(mainPage, scenarios.uncertainId, evidenceDir, '04-uncertain-en.png');

    host.setDesktopProjectionDegraded(true);
    await activateConversation(mainPage, scenarios.degradedConversationName);
    const degradedWarning = mainPage.locator(
      `[data-testid="approval-projection-degraded-${scenarios.degradedId}"]`,
    );
    await degradedWarning.waitFor({ state: 'visible', timeout: 20000 });
    await waitForText(degradedWarning, 'You can still approve or reject');
    assert.equal(
      await mainPage
        .locator(`[data-testid="approval-native-actions-${scenarios.degradedId}"] button`)
        .count(),
      2,
      'Degraded projection must retain both safe binary actions',
    );
    await captureCard(mainPage, scenarios.degradedId, evidenceDir, '05-degraded-en.png');
    host.setDesktopProjectionDegraded(false);

    await activateConversation(mainPage, scenarios.mainConversationName);
    await selectLocale(mainPage, 'pt');
    await waitForText(
      mainPage.locator(`[data-testid="approval-status-${scenarios.pendingId}"]`),
      'Decisão pendente',
    );
    await captureCard(mainPage, scenarios.pendingId, evidenceDir, '06-pending-pt.png');

    await selectLocale(mainPage, 'ar');
    const localizedPending = mainPage.locator(`[data-testid="approval-card-${scenarios.pendingId}"]`);
    await waitForText(
      mainPage.locator(`[data-testid="approval-status-${scenarios.pendingId}"]`),
      'قرار معلق',
    );
    assert.equal(await localizedPending.getAttribute('dir'), 'rtl');
    const requesterArrow = localizedPending.getByText('→', { exact: true });
    assert.equal(await requesterArrow.count(), 1, 'Pending card must expose one requester arrow');
    assert.equal(
      await requesterArrow.evaluate((element) => getComputedStyle(element).rotate),
      '180deg',
      'The requester arrow must point left in the Arabic RTL card',
    );
    await captureCard(mainPage, scenarios.pendingId, evidenceDir, '07-pending-ar-rtl.png');
    await mainPage.screenshot({ path: path.join(evidenceDir, '08-conversations-ar-rtl.png') });

    const pendingStatusName = (
      await mainPage.locator(`[data-testid="approval-status-${scenarios.pendingId}"]`).textContent()
    )?.trim();
    const pendingActionNames = (
      await localizedPending.getByRole('button').allTextContents()
    ).map((name) => name.trim()).filter(Boolean);
    assert.deepEqual(
      pendingActionNames,
      ['موافقة', 'رفض'],
      'Pending actions must remain localized and ordered Approve then Reject in Arabic',
    );
    const localizedActionExpectations = [
      [scenarios.decidedId, []],
      [scenarios.failedId, ['إعادة المحاولة']],
      [scenarios.uncertainId, ['تأكيد التنفيذ', 'تعيين كفاشل']],
    ];
    for (const [approvalId, expectedActions] of localizedActionExpectations) {
      const card = mainPage.locator(`[data-testid="approval-card-${approvalId}"]`);
      const actualActions = (await card.getByRole('button').allTextContents())
        .map((name) => name.trim())
        .filter(Boolean);
      assert.deepEqual(
        actualActions,
        expectedActions,
        `Arabic card ${approvalId} must not leak English action labels`,
      );
      assert.ok(
        await card.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        `Arabic card ${approvalId} must not overflow horizontally`,
      );
    }
    for (const approvalId of [scenarios.decidedId, scenarios.failedId, scenarios.uncertainId]) {
      const cardText = await mainPage
        .locator(`[data-testid="approval-card-${approvalId}"]`)
        .innerText();
      assert.doesNotMatch(
        cardText,
        /Approve/,
        `Arabic card ${approvalId} must not leak the stored English answer label`,
      );
    }
    // The uncertain execution state is a status notice, not an action error. The action error
    // produced on the main conversation is intentionally cleared when the conversation changes,
    // so assert the localized state notice that remains rendered after returning here.
    const localizedNoticeExpectations = [
      [scenarios.uncertainId, 'تمت الموافقة، نتيجة التنفيذ غير مؤكدة — تحقق قبل إعادة المحاولة'],
    ];
    for (const [approvalId, expectedNotice] of localizedNoticeExpectations) {
      const notice = mainPage.locator(`[data-testid="approval-execution-warning-${approvalId}"]`);
      await waitForText(notice, expectedNotice);
      assert.doesNotMatch(
        await notice.textContent(),
        /Approved|verify before retrying|Execution failed/,
        'The uncertain execution notice must follow the active Arabic locale',
      );
    }

    cdp = await mainPage.context().newCDPSession(mainPage);
    const accessibilityTree = await cdp.send('Accessibility.getFullAXTree');
    writeJson(path.join(evidenceDir, 'accessibility-tree-ar.json'), accessibilityTree);
    const cardAriaSnapshot = await localizedPending.ariaSnapshot();
    fs.writeFileSync(path.join(evidenceDir, 'approval-card-ar.aria.yml'), cardAriaSnapshot, 'utf8');
    const accessibleNodes = accessibilityTree.nodes.filter((node) => !node.ignored);
    const accessibleNodesById = new Map(accessibilityTree.nodes.map((node) => [node.nodeId, node]));
    const pendingStatusExposesText = accessibleNodes.some((node) => {
      if (node.role?.value !== 'status') return false;
      const pending = [...(node.childIds ?? [])];
      const visited = new Set();
      while (pending.length > 0) {
        const nodeId = pending.shift();
        if (!nodeId || visited.has(nodeId)) continue;
        visited.add(nodeId);
        const descendant = accessibleNodesById.get(nodeId);
        if (!descendant) continue;
        if (!descendant.ignored && descendant.name?.value === pendingStatusName) return true;
        pending.push(...(descendant.childIds ?? []));
      }
      return false;
    });
    assert.ok(
      pendingStatusExposesText,
      'Chromium accessibility tree must expose the pending status region and its text',
    );
    for (const actionName of pendingActionNames) {
      assert.ok(
        accessibleNodes.some(
          (node) => node.role?.value === 'button' && node.name?.value === actionName,
        ),
        `Chromium accessibility tree must expose the pending action ${actionName}`,
      );
      assert.ok(
        cardAriaSnapshot.includes(actionName),
        `Card accessibility snapshot must include the pending action ${actionName}`,
      );
    }

    if (holdForNvda) {
      await pauseForNvda(mainPage, scenarios, evidenceDir);
    }

    const consoleErrors = consoleEntries.filter((entry) => entry.type === 'error');
    const summary = {
      ok: consoleErrors.length === 0 && pageErrors.length === 0,
      conversationId: scenarios.mainConversationId,
      degradedConversationId: scenarios.degradedConversationId,
      keyboardFocusVerified: true,
      locales: ['en', 'pt', 'ar'],
      rtlVerified: true,
      states: ['pending', 'decided', 'failed', 'uncertain', 'degraded'],
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      accessibilityNodeCount: accessibleNodes.length,
      screenReaderEvidence: 'Chromium accessibility tree only; NVDA requires a separate OS-level pass',
    };
    writeJson(path.join(evidenceDir, 'summary.json'), summary);
    assert.deepEqual(pageErrors, [], 'Renderer must not emit page errors');
    assert.deepEqual(consoleErrors, [], 'Renderer console must not emit errors');
    return summary;
  } catch (error) {
    try {
      await mainPage.screenshot({ path: path.join(evidenceDir, '99-failure.png'), fullPage: true });
    } catch (screenshotError) {
      consoleEntries.push({
        type: 'warning',
        text: `Failed to capture approval failure screenshot: ${screenshotError instanceof Error ? screenshotError.message : String(screenshotError)}`,
      });
    }
    throw error;
  } finally {
    host.setDesktopProjectionDegraded(false);
    if (cdp) {
      try {
        await cdp.detach();
      } catch (error) {
        consoleEntries.push({
          type: 'warning',
          text: `Failed to detach approval accessibility CDP session: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    writeJson(path.join(evidenceDir, 'console.json'), { consoleEntries, pageErrors });
  }
}
