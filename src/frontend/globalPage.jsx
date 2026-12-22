import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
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
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const pageContainerStyle = xcss({
  padding: 'space.300',
});

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

const sectionCardStyle = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

function getRiskAppearance(riskClass) {
  if (riskClass === 'Class I') return 'removed';
  if (riskClass === 'Class II') return 'moved';
  return 'inprogress';
}

function getDeviceStatusAppearance(status) {
  if (status === 'QUARANTINED') return 'moved';
  if (status === 'REPLACED') return 'success';
  return 'default';
}

const App = () => {
  const [state, setState] = useState(null);
  const [twgState, setTwgState] = useState(null);
  const [twgLoading, setTwgLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null);
  const [selectedProject, setSelectedProject] = useState('');
  const [banner, setBanner] = useState(null);

  const applyResponse = (data) => {
    setState(data);
    if (data?.statusMessage) {
      setBanner(data.statusMessage);
    }
    if (Array.isArray(data?.projects) && data.projects.length > 0) {
      setSelectedProject((prev) => {
        if (prev && data.projects.some((p) => p.key === prev)) {
          return prev;
        }
        const medProject = data.projects.find((p) => p.key.toUpperCase() === 'MED');
        return medProject ? medProject.key : data.projects[0].key;
      });
    }
  };

  const loadTeamworkGraph = async () => {
    setTwgLoading(true);
    try {
      const graphData = await invoke('getTeamworkGraphContext');
      setTwgState(graphData);
    } catch (err) {
      console.log('Teamwork Graph background load skipped:', err.message);
    } finally {
      setTwgLoading(false);
    }
  };

  const loadState = async () => {
    setLoading(true);
    try {
      const data = await invoke('getDashboardState');
      applyResponse(data);
      // Load Teamwork Graph asynchronously in the background so UI appears instantly
      loadTeamworkGraph();
    } catch (err) {
      setBanner(`Error loading MedGuard state: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const runAction = async (actionKey, resolverName, payload = {}) => {
    setBusyAction(actionKey);
    try {
      const data = await invoke(resolverName, payload);
      applyResponse(data);
    } catch (err) {
      setBanner(`Action failed: ${err.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !state) {
    return (
      <Box xcss={pageContainerStyle}>
        <Inline alignBlock="center" space="space.150">
          <Spinner size="medium" />
          <Text>Loading MedGuard Context Command Center...</Text>
        </Inline>
      </Box>
    );
  }

  const devices = state?.devices || [];
  const recalls = state?.recalls || [];
  const audit = state?.audit || [];
  const projects = state?.projects || [];
  const twg = twgState || {
    connected: false,
    graphNodesCount: 0,
    connectedWorkItems: [],
    connectedSops: [],
    note: twgLoading ? 'Loading Teamwork Graph context...' : '',
  };
  const metrics = state?.metrics || {
    totalDevices: 0,
    totalRecalls: 0,
    classICount: 0,
    impactedTotal: 0,
    activeAtRisk: 0,
    containedCount: 0,
    overallContainment: 100,
  };

  const projectOptions = projects.map((p) => ({
    label: `${p.key} - ${p.name}`,
    value: p.key,
  }));

  const selectedProjectOption =
    projectOptions.find((opt) => opt.value === selectedProject) || projectOptions[0] || null;

  // Table 1: Active FDA Recalls
  const recallHead = {
    cells: [
      { key: 'recall', content: 'Recall & Source' },
      { key: 'risk', content: 'FDA Risk' },
      { key: 'device', content: 'Device & Affected Lots' },
      { key: 'blast', content: 'Ward Blast Radius' },
      { key: 'actions', content: 'Clinical Action' },
    ],
  };

  const recallRows = recalls.map((recall) => {
    const blast = recall.blastRadius || {
      totalMatched: 0,
      activeAtRiskCount: 0,
      containmentPercent: 100,
      affectedWards: [],
    };
    const isCreating = busyAction === `create-${recall.recallId}`;
    const isQuarantining = busyAction === `quarantine-${recall.recallId}`;

    return {
      key: recall.recallId,
      cells: [
        {
          key: 'recall',
          content: (
            <Stack space="space.050">
              <Text>
                <Strong>{recall.recallId}</Strong>
              </Text>
              <Inline space="space.050">
                <Lozenge appearance={recall.source === 'openFDA' ? 'new' : 'default'}>
                  {recall.source}
                </Lozenge>
                <Text>{recall.fdaNumber}</Text>
              </Inline>
            </Stack>
          ),
        },
        {
          key: 'risk',
          content: (
            <Lozenge appearance={getRiskAppearance(recall.riskClass)} isBold>
              {recall.riskClass}
            </Lozenge>
          ),
        },
        {
          key: 'device',
          content: (
            <Stack space="space.050">
              <Text>
                <Strong>{recall.deviceModel}</Strong>
              </Text>
              <Text>{recall.reason}</Text>
              <Text>
                Lots: {recall.affectedLots.length > 0 ? recall.affectedLots.join(', ') : 'Model-level notice'}
              </Text>
            </Stack>
          ),
        },
        {
          key: 'blast',
          content: (
            <Stack space="space.050">
              <Text>
                <Strong>{blast.totalMatched}</Strong> matched ({blast.activeAtRiskCount} active at risk)
              </Text>
              <Text>
                Wards: {blast.affectedWards.length > 0 ? blast.affectedWards.join(', ') : 'No local match'}
              </Text>
              <ProgressBar
                ariaLabel={`Containment for ${recall.recallId}`}
                value={blast.containmentPercent / 100}
                appearance={blast.containmentPercent === 100 ? 'success' : 'default'}
              />
            </Stack>
          ),
        },
        {
          key: 'actions',
          content: (
            <Stack space="space.100">
              {recall.linkedIssueKey ? (
                <Lozenge appearance="inprogress" isBold>
                  Jira: {recall.linkedIssueKey}
                </Lozenge>
              ) : (
                <LoadingButton
                  appearance="primary"
                  isLoading={isCreating}
                  isDisabled={!selectedProject}
                  onClick={() =>
                    runAction(`create-${recall.recallId}`, 'createRecallIncident', {
                      recallId: recall.recallId,
                      projectKey: selectedProject,
                    })
                  }
                >
                  Create Jira Ticket
                </LoadingButton>
              )}
              {blast.activeAtRiskCount > 0 && (
                <LoadingButton
                  appearance="warning"
                  isLoading={isQuarantining}
                  onClick={() =>
                    runAction(`quarantine-${recall.recallId}`, 'quarantineRecallDevices', {
                      recallId: recall.recallId,
                    })
                  }
                >
                  Quarantine ({blast.activeAtRiskCount})
                </LoadingButton>
              )}
            </Stack>
          ),
        },
      ],
    };
  });

  // Table 2: Hospital Device Fleet
  const deviceHead = {
    cells: [
      { key: 'serial', content: 'Serial & Lot' },
      { key: 'model', content: 'Device Model' },
      { key: 'ward', content: 'Ward & Location' },
      { key: 'recallStatus', content: 'Recall Match' },
      { key: 'status', content: 'Unit Status' },
      { key: 'action', content: 'Action' },
    ],
  };

  const deviceRows = devices.map((dev) => {
    const isBusy = busyAction === `toggle-${dev.id}`;
    const isImpacted = dev.matchedRecallIds && dev.matchedRecallIds.length > 0;
    const nextActionLabel =
      dev.status === 'ACTIVE'
        ? 'Quarantine Unit'
        : dev.status === 'QUARANTINED'
        ? 'Mark Replaced'
        : 'Reset Active';

    return {
      key: dev.id,
      cells: [
        {
          key: 'serial',
          content: (
            <Stack space="space.050">
              <Text>
                <Strong>{dev.serialNumber}</Strong>
              </Text>
              <Text>{dev.lotNumber}</Text>
            </Stack>
          ),
        },
        {
          key: 'model',
          content: (
            <Stack space="space.050">
              <Text>{dev.model}</Text>
              <Text>FW: {dev.firmware}</Text>
            </Stack>
          ),
        },
        {
          key: 'ward',
          content: (
            <Stack space="space.050">
              <Text>
                <Strong>{dev.ward}</Strong>
              </Text>
              <Text>{dev.location}</Text>
            </Stack>
          ),
        },
        {
          key: 'recallStatus',
          content: isImpacted ? (
            <Lozenge appearance={getRiskAppearance(dev.highestRisk)} isBold>
              {dev.highestRisk}: {dev.matchedRecallIds.join(', ')}
            </Lozenge>
          ) : (
            <Lozenge appearance="success">Verified Safe</Lozenge>
          ),
        },
        {
          key: 'status',
          content: (
            <Lozenge appearance={getDeviceStatusAppearance(dev.status)} isBold>
              {dev.status}
            </Lozenge>
          ),
        },
        {
          key: 'action',
          content: (
            <LoadingButton
              appearance={dev.status === 'ACTIVE' && isImpacted ? 'warning' : 'default'}
              isLoading={isBusy}
              onClick={() =>
                runAction(`toggle-${dev.id}`, 'toggleDeviceStatus', { deviceId: dev.id })
              }
            >
              {nextActionLabel}
            </LoadingButton>
          ),
        },
      ],
    };
  });

  // Table 3: Audit Trail
  const auditHead = {
    cells: [
      { key: 'time', content: 'Timestamp (UTC)' },
      { key: 'action', content: 'Action' },
      { key: 'ref', content: 'Reference' },
      { key: 'details', content: 'Details' },
    ],
  };

  const auditRows = audit.map((item) => ({
    key: item.id,
    cells: [
      { key: 'time', content: <Text>{item.timestamp.replace('T', ' ').slice(0, 19)}</Text> },
      {
        key: 'action',
        content: <Lozenge appearance="inprogress">{item.action}</Lozenge>,
      },
      {
        key: 'ref',
        content: (
          <Text>
            <Strong>{item.refId}</Strong>
          </Text>
        ),
      },
      { key: 'details', content: <Text>{item.details}</Text> },
    ],
  }));

  return (
    <Box xcss={pageContainerStyle}>
      <Stack space="space.250">
        {/* Header Bar */}
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Heading as="h1">MedGuard Context — Recall Command Center</Heading>
              <Lozenge appearance="success" isBold>
                Zero-PHI • HIPAA-Safe
              </Lozenge>
            </Inline>
            <Text>
              Real-time FDA medical device recall matching, hospital ward blast-radius tracking, and
              audit-ready Jira response.
            </Text>
          </Stack>

          <ButtonGroup>
            <LoadingButton
              appearance="primary"
              isLoading={busyAction === 'seed'}
              onClick={() => runAction('seed', 'seedDemoHospital')}
            >
              Load Hospital Demo Data
            </LoadingButton>
            <LoadingButton
              appearance="default"
              isLoading={busyAction === 'fda'}
              onClick={() => runAction('fda', 'syncOpenFda')}
            >
              Sync Live openFDA
            </LoadingButton>
            <Button appearance="subtle" onClick={loadState}>
              Refresh
            </Button>
          </ButtonGroup>
        </Inline>

        {/* Status Notification Banner */}
        {banner && (
          <SectionMessage title="MedGuard Update" appearance="information">
            <Text>{banner}</Text>
          </SectionMessage>
        )}

        {/* Empty State for First-Time Judges / Installs */}
        {devices.length === 0 && recalls.length === 0 ? (
          <Box xcss={sectionCardStyle}>
            <EmptyState
              header="No Hospital Inventory Loaded Yet"
              description="Click below to load 15 realistic biomedical devices (ICU, ER, Operating Room, Pediatrics) and 3 active FDA recalls so you can test the full clinical recall response workflow in seconds."
              primaryAction={
                <LoadingButton
                  appearance="primary"
                  isLoading={busyAction === 'seed'}
                  onClick={() => runAction('seed', 'seedDemoHospital')}
                >
                  Load Hospital Demo Data
                </LoadingButton>
              }
            />
          </Box>
        ) : (
          <Stack space="space.250">
            {/* KPI Summary Row */}
            <Inline space="space.200" shouldWrap>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Active FDA Recalls</Text>
                  <Heading as="h2">{String(metrics.totalRecalls)}</Heading>
                  <Lozenge appearance="removed" isBold>
                    {metrics.classICount} Class I Critical
                  </Lozenge>
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Units Active At Risk</Text>
                  <Heading as="h2">{String(metrics.activeAtRisk)}</Heading>
                  <Lozenge appearance={metrics.activeAtRisk > 0 ? 'removed' : 'success'}>
                    {metrics.activeAtRisk > 0 ? 'Immediate Action Needed' : 'All Contained'}
                  </Lozenge>
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Recall Containment</Text>
                  <Heading as="h2">{`${metrics.overallContainment}%`}</Heading>
                  <ProgressBar
                    ariaLabel="Overall recall containment"
                    value={metrics.overallContainment / 100}
                    appearance={metrics.overallContainment === 100 ? 'success' : 'default'}
                  />
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Hospital Fleet Tracked</Text>
                  <Heading as="h2">{String(metrics.totalDevices)}</Heading>
                  <Lozenge appearance="inprogress">4 Clinical Wards</Lozenge>
                </Stack>
              </Box>
            </Inline>

            {/* Target Jira Project Selector */}
            <Box xcss={sectionCardStyle}>
              <Inline space="space.200" alignBlock="center" shouldWrap>
                <Text>
                  <Strong>Target Jira Project for 1-Click Recall Incidents:</Strong>
                </Text>
                {projectOptions.length > 0 ? (
                  <Select
                    options={projectOptions}
                    value={selectedProjectOption}
                    onChange={(opt) => setSelectedProject(opt?.value || '')}
                  />
                ) : (
                  <Lozenge appearance="moved">No Jira projects found — create one first</Lozenge>
                )}
              </Inline>
            </Box>

            {/* Main Workspace Tabs */}
            <Tabs id="medguard-tabs">
              <TabList>
                <Tab>{`Active FDA Recalls (${recalls.length})`}</Tab>
                <Tab>{`Hospital Device Fleet (${devices.length})`}</Tab>
                <Tab>{`Teamwork Graph Context (${twg.connectedWorkItems.length + twg.connectedSops.length})`}</Tab>
                <Tab>{`Clinical Audit Trail (${audit.length})`}</Tab>
              </TabList>

              <TabPanel>
                <Box xcss={sectionCardStyle}>
                  <DynamicTable
                    head={recallHead}
                    rows={recallRows}
                    emptyView={<Text>No recalls loaded.</Text>}
                  />
                </Box>
              </TabPanel>

              <TabPanel>
                <Box xcss={sectionCardStyle}>
                  <DynamicTable
                    head={deviceHead}
                    rows={deviceRows}
                    rowsPerPage={10}
                    emptyView={<Text>No hospital devices loaded.</Text>}
                  />
                </Box>
              </TabPanel>

              <TabPanel>
                <Box xcss={sectionCardStyle}>
                  <Stack space="space.200">
                    <Inline spread="space-between" alignBlock="center" shouldWrap>
                      <Inline space="space.100" alignBlock="center">
                        <Heading as="h3">Atlassian Teamwork Graph — Cross-Product Context</Heading>
                        <Lozenge appearance={twg.connected ? 'success' : 'inprogress'} isBold>
                          {twg.connected ? 'TWG API Connected' : 'TWG Ready'}
                        </Lozenge>
                      </Inline>
                      <Text>
                        <Strong>Graph Nodes Queried:</Strong> {String(twg.graphNodesCount || 0)}
                      </Text>
                    </Inline>

                    <Text>
                      MedGuard queries Atlassian&apos;s Teamwork Graph API (
                      <Strong>requestTeamworkGraph</Strong>) to connect biomedical engineers,
                      active Jira recall tickets, and Confluence clinical safety SOPs across your
                      organization.
                    </Text>

                    <Stack space="space.100">
                      <Heading as="h4">
                        Connected Jira Clinical Work Items ({twg.connectedWorkItems.length})
                      </Heading>
                      {twg.connectedWorkItems.length > 0 ? (
                        twg.connectedWorkItems.map((item) => (
                          <Inline key={item.ari || item.key} space="space.100" alignBlock="center">
                            <Lozenge appearance={item.isRecallTicket ? 'removed' : 'inprogress'}>
                              {item.key}
                            </Lozenge>
                            <Text>{item.summary}</Text>
                            <Lozenge appearance="default">{item.status}</Lozenge>
                          </Inline>
                        ))
                      ) : (
                        <Text>
                          Create a Jira recall ticket from the Active FDA Recalls tab to see it
                          indexed in Teamwork Graph.
                        </Text>
                      )}
                    </Stack>

                    <Stack space="space.100">
                      <Heading as="h4">
                        Connected Confluence Safety SOPs ({twg.connectedSops.length})
                      </Heading>
                      {twg.connectedSops.length > 0 ? (
                        twg.connectedSops.map((sop) => (
                          <Inline key={sop.id} space="space.100" alignBlock="center">
                            <Lozenge appearance="success">Confluence SOP</Lozenge>
                            <Text>
                              <Strong>{sop.title}</Strong>
                            </Text>
                          </Inline>
                        ))
                      ) : (
                        <Text>
                          Publish an Audit Report or create a Confluence Safety SOP page to see it
                          linked here.
                        </Text>
                      )}
                    </Stack>
                  </Stack>
                </Box>
              </TabPanel>

              <TabPanel>
                <Box xcss={sectionCardStyle}>
                  <DynamicTable
                    head={auditHead}
                    rows={auditRows}
                    rowsPerPage={10}
                    emptyView={<Text>No audit events recorded yet.</Text>}
                  />
                </Box>
              </TabPanel>
            </Tabs>
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
