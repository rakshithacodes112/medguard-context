import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const containerStyle = xcss({
  padding: 'space.150',
});

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
});

function getRiskAppearance(riskClass) {
  if (riskClass === 'Class I') return 'removed';
  if (riskClass === 'Class II') return 'moved';
  return 'inprogress';
}

function getStatusAppearance(status) {
  if (status === 'QUARANTINED') return 'moved';
  if (status === 'REPLACED') return 'success';
  return 'default';
}

const IssuePanelApp = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null);
  const [selectedRecallId, setSelectedRecallId] = useState('');
  const [banner, setBanner] = useState(null);

  const applyData = (res) => {
    setData(res);
    if (res?.statusMessage) {
      setBanner(res.statusMessage);
    }
    if (!selectedRecallId && Array.isArray(res?.allRecalls) && res.allRecalls.length > 0) {
      setSelectedRecallId(res.allRecalls[0].recallId);
    }
  };

  const loadContext = async () => {
    setLoading(true);
    try {
      const res = await invoke('getIssueRecallContext');
      applyData(res);
    } catch (err) {
      setBanner(`Failed to load recall context: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContext();
  }, []);

  const runAction = async (key, resolverName, payload = {}) => {
    setBusyAction(key);
    try {
      const res = await invoke(resolverName, payload);
      applyData(res);
    } catch (err) {
      setBanner(`Action error: ${err.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !data) {
    return (
      <Box xcss={containerStyle}>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Analyzing medical device recall blast radius...</Text>
        </Inline>
      </Box>
    );
  }

  const recall = data?.matchedRecall || null;
  const allRecalls = data?.allRecalls || [];
  const subtasks = data?.existingSubtasks || [];
  const relatedSops = data?.relatedSops || [];
  const twg = data?.teamworkGraph || null;

  // Case 1: No recalls seeded yet
  if (!recall && allRecalls.length === 0) {
    return (
      <Box xcss={containerStyle}>
        <SectionMessage title="MedGuard Inventory Not Loaded" appearance="information">
          <Text>
            Open <Strong>Apps → MedGuard Context</Strong> from the left sidebar and click{' '}
            <Strong>Load Hospital Demo Data</Strong> to activate live recall blast-radius tracking
            on Jira tickets.
          </Text>
        </SectionMessage>
      </Box>
    );
  }

  // Case 2: Recalls exist, but this Jira issue isn't linked to one yet
  if (!recall) {
    const recallOptions = allRecalls.map((r) => ({
      label: `[${r.riskClass}] ${r.recallId} — ${r.deviceModel}`,
      value: r.recallId,
    }));
    const selectedOpt =
      recallOptions.find((o) => o.value === selectedRecallId) || recallOptions[0] || null;

    return (
      <Box xcss={containerStyle}>
        <Stack space="space.150">
          {banner && (
            <SectionMessage title="MedGuard Context" appearance="information">
              <Text>{banner}</Text>
            </SectionMessage>
          )}
          <Box xcss={cardStyle}>
            <Stack space="space.150">
              <Inline space="space.100" alignBlock="center">
                <Heading as="h3">Link a Medical Device Recall to This Ticket</Heading>
                <Lozenge appearance="success">Zero-PHI</Lozenge>
              </Inline>
              <Text>
                No recall ID or lot number was auto-detected in this issue. Select an active FDA
                recall below to attach its live hospital ward blast radius:
              </Text>
              <Inline space="space.150" alignBlock="center" shouldWrap>
                <Select
                  options={recallOptions}
                  value={selectedOpt}
                  onChange={(opt) => setSelectedRecallId(opt?.value || '')}
                />
                <LoadingButton
                  appearance="primary"
                  isLoading={busyAction === 'link'}
                  isDisabled={!selectedOpt}
                  onClick={() =>
                    runAction('link', 'linkRecallToIssue', { recallId: selectedOpt?.value })
                  }
                >
                  Attach Recall Context
                </LoadingButton>
              </Inline>
            </Stack>
          </Box>
        </Stack>
      </Box>
    );
  }

  // Case 3: Matched Recall! Render full clinical blast-radius dashboard
  const blast = recall.blastRadius || {
    matchedDevices: [],
    totalMatched: 0,
    containedCount: 0,
    activeAtRiskCount: 0,
    containmentPercent: 100,
    affectedWards: [],
  };

  const deviceHead = {
    cells: [
      { key: 'serial', content: 'Serial & Lot' },
      { key: 'ward', content: 'Ward & Location' },
      { key: 'firmware', content: 'Firmware' },
      { key: 'status', content: 'Status' },
      { key: 'action', content: 'Action' },
    ],
  };

  const deviceRows = blast.matchedDevices.map((dev) => {
    const isBusy = busyAction === `dev-${dev.id}`;
    const btnLabel =
      dev.status === 'ACTIVE'
        ? 'Quarantine'
        : dev.status === 'QUARANTINED'
        ? 'Mark Replaced'
        : 'Reset Active';

    return {
      key: dev.id,
      cells: [
        {
          key: 'serial',
          content: (
            <Stack space="space.025">
              <Text>
                <Strong>{dev.serialNumber}</Strong>
              </Text>
              <Text>{dev.lotNumber}</Text>
            </Stack>
          ),
        },
        {
          key: 'ward',
          content: (
            <Stack space="space.025">
              <Text>
                <Strong>{dev.ward}</Strong>
              </Text>
              <Text>{dev.location}</Text>
            </Stack>
          ),
        },
        { key: 'firmware', content: <Text>{dev.firmware}</Text> },
        {
          key: 'status',
          content: (
            <Lozenge appearance={getStatusAppearance(dev.status)} isBold>
              {dev.status}
            </Lozenge>
          ),
        },
        {
          key: 'action',
          content: (
            <LoadingButton
              appearance={dev.status === 'ACTIVE' ? 'warning' : 'default'}
              isLoading={isBusy}
              onClick={() =>
                runAction(`dev-${dev.id}`, 'toggleIssueDeviceStatus', {
                  deviceId: dev.id,
                  recallId: recall.recallId,
                })
              }
            >
              {btnLabel}
            </LoadingButton>
          ),
        },
      ],
    };
  });

  return (
    <Box xcss={containerStyle}>
      <Stack space="space.200">
        {banner && (
          <SectionMessage title="MedGuard Update" appearance="confirmation">
            <Text>{banner}</Text>
          </SectionMessage>
        )}

        {/* Top Risk & Recall Header */}
        <Box xcss={cardStyle}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center" shouldWrap>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={getRiskAppearance(recall.riskClass)} isBold>
                  {recall.riskClass}
                </Lozenge>
                <Heading as="h3">
                  {recall.recallId} — {recall.deviceModel}
                </Heading>
                <Lozenge appearance={recall.source === 'openFDA' ? 'new' : 'default'}>
                  {recall.source}
                </Lozenge>
                <Lozenge appearance="success">Zero-PHI</Lozenge>
              </Inline>
              <Button appearance="subtle" onClick={loadContext}>
                Refresh
              </Button>
            </Inline>

            <Text>{recall.reason}</Text>

            <Inline space="space.200" shouldWrap>
              <Text>
                <Strong>FDA Notice:</Strong> {recall.fdaNumber}
              </Text>
              <Text>
                <Strong>Affected Lots:</Strong>{' '}
                {recall.affectedLots.length > 0
                  ? recall.affectedLots.join(', ')
                  : 'Model-level notice'}
              </Text>
              <Text>
                <Strong>Priority Wards:</Strong>{' '}
                {blast.affectedWards.length > 0 ? blast.affectedWards.join(' → ') : 'None matched'}
              </Text>
            </Inline>

            <SectionMessage title="Confluence Safety SOP Context" appearance="information">
              <Stack space="space.050">
                <Text>
                  <Strong>Recommended Protocol:</Strong> {recall.recommendedSop}
                </Text>
                {relatedSops.length > 0 && (
                  <Text>
                    <Strong>Matched Live Confluence Pages:</Strong>{' '}
                    {relatedSops.map((p) => p.title).join(' | ')}
                  </Text>
                )}
              </Stack>
            </SectionMessage>

            {/* Containment Progress */}
            <Stack space="space.050">
              <Inline spread="space-between" alignBlock="center">
                <Text>
                  <Strong>
                    Containment Progress: {blast.containedCount} / {blast.totalMatched} units
                    contained ({blast.containmentPercent}%)
                  </Strong>
                </Text>
                <Lozenge appearance={blast.activeAtRiskCount > 0 ? 'removed' : 'success'} isBold>
                  {blast.activeAtRiskCount > 0
                    ? `${blast.activeAtRiskCount} Active At Risk`
                    : '100% Contained'}
                </Lozenge>
              </Inline>
              <ProgressBar
                ariaLabel="Ward containment progress"
                value={blast.containmentPercent / 100}
                appearance={blast.containmentPercent === 100 ? 'success' : 'default'}
              />
            </Stack>

            {/* Primary Action Buttons */}
            <ButtonGroup>
              <LoadingButton
                appearance="primary"
                isLoading={busyAction === 'subtasks'}
                isDisabled={blast.affectedWards.length === 0}
                onClick={() =>
                  runAction('subtasks', 'createWardSubtasks', { recallId: recall.recallId })
                }
              >
                Create Ward Subtasks ({blast.affectedWards.length})
              </LoadingButton>

              {blast.activeAtRiskCount > 0 && (
                <LoadingButton
                  appearance="warning"
                  isLoading={busyAction === 'quarantine-all'}
                  onClick={() =>
                    runAction('quarantine-all', 'quarantineIssueRecallDevices', {
                      recallId: recall.recallId,
                    })
                  }
                >
                  Quarantine All ({blast.activeAtRiskCount})
                </LoadingButton>
              )}

              <LoadingButton
                appearance="default"
                isLoading={busyAction === 'confluence'}
                onClick={() =>
                  runAction('confluence', 'publishIssueComplianceReport', {
                    recallId: recall.recallId,
                  })
                }
              >
                Publish Confluence Audit Report
              </LoadingButton>
            </ButtonGroup>
          </Stack>
        </Box>

        {/* Impacted Equipment Blast Radius Table */}
        <Box xcss={cardStyle}>
          <Stack space="space.100">
            <Heading as="h4">
              Matched Hospital Equipment ({blast.totalMatched} unit{blast.totalMatched === 1 ? '' : 's'})
            </Heading>
            <DynamicTable
              head={deviceHead}
              rows={deviceRows}
              emptyView={<Text>No local hospital devices match this recall lot.</Text>}
            />
          </Stack>
        </Box>

        {/* Teamwork Graph Cross-Product Context */}
        {twg && (
          <Box xcss={cardStyle}>
            <Stack space="space.075">
              <Inline space="space.100" alignBlock="center">
                <Heading as="h4">Teamwork Graph Organizational Context</Heading>
                <Lozenge appearance={twg.connected ? 'success' : 'inprogress'} isBold>
                  {twg.connected ? `TWG Connected (${twg.graphNodesCount} nodes)` : 'TWG Active'}
                </Lozenge>
              </Inline>
              {twg.connectedWorkItems && twg.connectedWorkItems.length > 0 ? (
                twg.connectedWorkItems.slice(0, 4).map((item) => (
                  <Inline key={item.ari || item.key} space="space.100" alignBlock="center">
                    <Lozenge appearance={item.isRecallTicket ? 'removed' : 'default'}>
                      {item.key}
                    </Lozenge>
                    <Text>{item.summary}</Text>
                  </Inline>
                ))
              ) : (
                <Text>
                  Connected via Atlassian Teamwork Graph API across Jira &amp; Confluence.
                </Text>
              )}
            </Stack>
          </Box>
        )}

        {/* Existing Ward Subtasks Summary */}
        {subtasks.length > 0 && (
          <Box xcss={cardStyle}>
            <Stack space="space.075">
              <Heading as="h4">Linked Jira Ward Tasks ({subtasks.length})</Heading>
              {subtasks.map((st) => (
                <Inline key={st.key} space="space.100" alignBlock="center">
                  <Lozenge appearance="inprogress">{st.key}</Lozenge>
                  <Text>{st.summary}</Text>
                  <Lozenge appearance={st.status === 'Done' ? 'success' : 'default'}>
                    {st.status}
                  </Lozenge>
                </Inline>
              ))}
            </Stack>
          </Box>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
