import api, { route, fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import Resolver from '@forge/resolver';
import {
  STORAGE_KEYS,
  getDemoDevices,
  getDemoRecalls,
  computeRecallBlastRadius,
  fetchLiveOpenFdaRecalls,
} from './data/demoData';

const resolver = new Resolver();

// ---------------------------------------------------------------------------
// Internal Helpers: Storage, Audit Trail, Jira & Confluence APIs
// ---------------------------------------------------------------------------

async function loadCollections() {
  const [devices, recalls, audit] = await Promise.all([
    kvs.get(STORAGE_KEYS.DEVICES),
    kvs.get(STORAGE_KEYS.RECALLS),
    kvs.get(STORAGE_KEYS.AUDIT),
  ]);
  return {
    devices: Array.isArray(devices) ? devices : [],
    recalls: Array.isArray(recalls) ? recalls : [],
    audit: Array.isArray(audit) ? audit : [],
  };
}

async function appendAuditEntry(action, refId, details) {
  const existing = (await kvs.get(STORAGE_KEYS.AUDIT)) || [];
  const entry = {
    id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    action,
    refId,
    details,
  };
  const updated = [entry, ...existing].slice(0, 50);
  await kvs.set(STORAGE_KEYS.AUDIT, updated);
  return updated;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Lists accessible standard Jira projects (excluding Jira Product Discovery spaces
 * where standard jira:issuePanel does not appear).
 */
async function fetchAccessibleJiraProjects() {
  try {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/project/search?maxResults=30`, {
        headers: { Accept: 'application/json' },
      });
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    const projects = Array.isArray(data?.values) ? data.values : [];
    const standardProjects = projects.filter((p) => p.projectTypeKey !== 'product_discovery');
    const usable = standardProjects.length > 0 ? standardProjects : projects;
    return usable.map((p) => ({
      key: p.key,
      name: p.name,
      projectTypeKey: p.projectTypeKey,
    }));
  } catch (err) {
    console.log('Unable to list Jira projects:', err.message);
    return [];
  }
}

async function resolveDefaultIssueTypeId(projectKey) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/project/${projectKey}`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) {
    return null;
  }
  const project = await res.json();
  const issueTypes = Array.isArray(project?.issueTypes) ? project.issueTypes : [];
  const standardTypes = issueTypes.filter((t) => !t.subtask && t.name !== 'Epic');
  const preferred =
    standardTypes.find((t) => t.name.toLowerCase() === 'task') ||
    standardTypes.find((t) => t.name.toLowerCase() === 'incident') ||
    standardTypes.find((t) => t.name.toLowerCase() === 'bug') ||
    standardTypes[0];
  return preferred ? preferred.id : null;
}

async function resolveSubtaskIssueTypeId(projectKey) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/project/${projectKey}`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) return { id: null, isSubtask: false };
  const project = await res.json();
  const types = Array.isArray(project?.issueTypes) ? project.issueTypes : [];
  const subtaskType = types.find((t) => t.subtask === true);
  if (subtaskType) {
    return { id: subtaskType.id, isSubtask: true };
  }
  const fallbackTask =
    types.find((t) => !t.subtask && t.name.toLowerCase() === 'task') ||
    types.find((t) => !t.subtask && t.name !== 'Epic');
  return { id: fallbackTask ? fallbackTask.id : null, isSubtask: false };
}

async function addJiraCommentInternal(issueId, commentText) {
  if (!issueId) return false;
  try {
    const bodyData = {
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [{ text: commentText, type: 'text' }],
          },
        ],
      },
    };
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyData),
    });
    return response.ok;
  } catch (error) {
    console.log('Failed to add Jira comment:', error.message);
    return false;
  }
}

function extractPlainTextFromAdf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (typeof node.text === 'string') return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractPlainTextFromAdf).join(' ');
  }
  return '';
}

async function fetchJiraIssueDetails(issueKey) {
  if (!issueKey) return null;
  try {
    const res = await api
      .asUser()
      .requestJira(
        route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels,project,issuetype,subtasks`,
        { headers: { Accept: 'application/json' } }
      );
    if (!res.ok) return null;
    return res.json();
  } catch (err) {
    console.log('Failed to fetch Jira issue:', err.message);
    return null;
  }
}

function findMatchingRecallForIssue(issue, issueKey, recalls) {
  if (issueKey) {
    const direct = recalls.find(
      (r) => r.linkedIssueKey && r.linkedIssueKey.toUpperCase() === String(issueKey).toUpperCase()
    );
    if (direct) return direct;
  }

  const summary = String(issue?.fields?.summary || '');
  const labels = Array.isArray(issue?.fields?.labels) ? issue.fields.labels.join(' ') : '';
  const desc = extractPlainTextFromAdf(issue?.fields?.description);
  const haystack = `${summary} ${labels} ${desc}`.toLowerCase();

  return (
    recalls.find((r) => {
      if (r.recallId && haystack.includes(r.recallId.toLowerCase())) return true;
      if (r.fdaNumber && haystack.includes(r.fdaNumber.toLowerCase())) return true;
      if (
        Array.isArray(r.affectedLots) &&
        r.affectedLots.some((lot) => lot && haystack.includes(String(lot).toLowerCase()))
      ) {
        return true;
      }
      if (
        r.deviceModel &&
        r.deviceModel.length >= 6 &&
        haystack.includes(r.deviceModel.toLowerCase())
      ) {
        return true;
      }
      return false;
    }) || null
  );
}

/**
 * Discovers accessible Confluence spaces via Confluence REST API v2.
 */
async function listConfluenceSpaces() {
  try {
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/api/v2/spaces?limit=20&status=current`, {
        headers: { Accept: 'application/json' },
      });
    if (!res.ok) {
      console.log('Confluence spaces lookup returned:', res.status);
      return [];
    }
    const data = await res.json();
    return Array.isArray(data?.results) ? data.results : [];
  } catch (err) {
    console.log('Confluence spaces lookup error:', err.message);
    return [];
  }
}

/**
 * Finds related Confluence Safety SOP pages for a given recall.
 */
async function findRelatedConfluenceSops(recall) {
  try {
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/api/v2/pages?limit=25&status=current`, {
        headers: { Accept: 'application/json' },
      });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Array.isArray(data?.results) ? data.results : [];
    const keywords = [
      'sop',
      'quarantine',
      'recall',
      'protocol',
      'safety',
      ...(String(recall?.deviceModel || '')
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4)),
    ];

    const matched = pages.filter((p) => {
      const title = String(p.title || '').toLowerCase();
      return keywords.some((kw) => title.includes(kw));
    });

    return matched.slice(0, 5).map((p) => ({
      id: p.id,
      title: p.title,
      spaceId: p.spaceId,
      webUrl: p?._links?.webui ? `/wiki${p._links.webui}` : null,
    }));
  } catch (err) {
    console.log('Confluence SOP lookup error:', err.message);
    return [];
  }
}

/**
 * Resolves the current user's Atlassian accountId via Jira /myself API when not in UI context.
 */
async function resolveCurrentAccountId(contextAccountId) {
  if (contextAccountId) return contextAccountId;
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const me = await res.json();
    return me?.accountId || null;
  } catch (err) {
    console.log('Could not resolve current user accountId:', err.message);
    return null;
  }
}

function withTimeout(promise, ms, fallbackValue) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Queries Atlassian's Teamwork Graph API (requestTeamworkGraph) for Jira work items
 * connected to the current biomedical engineer, then hydrates up to 4 ARIs in parallel.
 * Bounded by a strict timeout so UI screens never stall.
 */
async function queryTeamworkGraphClinicalContext(contextAccountId, recall = null) {
  const fallbackResult = {
    connected: false,
    userAri: null,
    source: 'Atlassian Teamwork Graph API',
    graphNodesCount: 0,
    connectedWorkItems: [],
    connectedSops: [],
    note: 'Teamwork Graph lookup timed out; click Refresh to retry.',
  };

  return withTimeout(
    (async () => {
      const [accountId, sops] = await Promise.all([
        resolveCurrentAccountId(contextAccountId),
        findRelatedConfluenceSops(recall),
      ]);
      const userAri = accountId ? `ari:cloud:identity::user/${accountId}` : null;

      if (!userAri) {
        return {
          connected: false,
          userAri: null,
          source: 'Atlassian Teamwork Graph API',
          graphNodesCount: 0,
          connectedWorkItems: [],
          connectedSops: sops,
          note: 'User ARI unavailable in this context.',
        };
      }

      const rootQuery = `
        query MedGuardTeamworkContext($userId: ID!) {
          atlassianUserReportedJiraWorkItems(userId: $userId) {
            edges {
              node {
                id
              }
            }
          }
          atlassianUserAssignedJiraWorkItems(userId: $userId) {
            edges {
              node {
                id
              }
            }
          }
        }
      `;

      const nestedQuery = `
        query MedGuardTeamworkContextNested($userId: ID!) {
          teamworkGraph {
            atlassianUserReportedJiraWorkItems(userId: $userId) {
              edges {
                node {
                  id
                }
              }
            }
            atlassianUserAssignedJiraWorkItems(userId: $userId) {
              edges {
                node {
                  id
                }
              }
            }
          }
        }
      `;

      const extractAris = (payload) => {
        const root = payload?.data?.teamworkGraph || payload?.data || {};
        const reported = root?.atlassianUserReportedJiraWorkItems?.edges || [];
        const assigned = root?.atlassianUserAssignedJiraWorkItems?.edges || [];
        const ids = [...reported, ...assigned]
          .map((edge) => edge?.node?.id)
          .filter((id) => typeof id === 'string');
        return [...new Set(ids)];
      };

      let graphConnected = false;
      let graphAris = [];
      let graphNote = 'Live Atlassian Teamwork Graph query executed.';

      try {
        let res = await api.asUser().requestTeamworkGraph(rootQuery, { userId: userAri });
        let json = await res.json();

        if (res.ok && !json?.errors) {
          graphConnected = true;
          graphAris = extractAris(json);
        } else {
          res = await api.asUser().requestTeamworkGraph(nestedQuery, { userId: userAri });
          json = await res.json();
          if (res.ok && !json?.errors) {
            graphConnected = true;
            graphAris = extractAris(json);
          } else {
            graphConnected = res.ok;
            graphNote =
              json?.errors?.[0]?.message ||
              `Teamwork Graph responded with HTTP ${res.status}.`;
          }
        }
      } catch (err) {
        console.log('Teamwork Graph query error:', err.message);
        graphNote = `Teamwork Graph query unavailable: ${err.message}`;
      }

      // Hydrate up to 4 Teamwork Graph Jira Issue ARIs IN PARALLEL (fast!)
      const connectedWorkItems = await Promise.all(
        graphAris.slice(0, 4).map(async (ari) => {
          const match = ari.match(/issue\/(\d+)$/);
          const numericId = match ? match[1] : null;
          if (numericId) {
            const issue = await fetchJiraIssueDetails(numericId);
            if (issue?.key) {
              return {
                ari,
                key: issue.key,
                summary: issue.fields?.summary || issue.key,
                status: issue.fields?.status?.name || 'Active',
                isRecallTicket: Array.isArray(issue.fields?.labels)
                  ? issue.fields.labels.includes('medguard-recall')
                  : false,
              };
            }
          }
          return {
            ari,
            key: ari.split('/').pop(),
            summary: 'Connected Teamwork Graph Work Item',
            status: 'Linked',
            isRecallTicket: false,
          };
        })
      );

      return {
        connected: graphConnected,
        userAri,
        source: 'Atlassian Teamwork Graph API',
        graphNodesCount: graphAris.length,
        connectedWorkItems,
        connectedSops: sops,
        note: graphNote,
      };
    })(),
    4500,
    fallbackResult
  );
}

/**
 * Publishes an Audit-Ready Clinical Compliance Closure Report page into Confluence.
 */
async function publishComplianceReportInternal({ recall, devices, issueKey, preferredSpaceKey }) {
  const spaces = await listConfluenceSpaces();
  if (spaces.length === 0) {
    return {
      ok: false,
      message:
        'Could not access Confluence spaces. Make sure med_labs is installed on Confluence too (forge install --demo-site -> Confluence).',
    };
  }

  let targetSpace = null;
  if (preferredSpaceKey) {
    targetSpace = spaces.find(
      (s) => String(s.key || '').toUpperCase() === String(preferredSpaceKey).toUpperCase()
    );
  }
  if (!targetSpace) {
    targetSpace =
      spaces.find((s) => /clin|med|safe|hosp|bio/i.test(`${s.name} ${s.key}`)) ||
      spaces.find((s) => s.type === 'global') ||
      spaces[0];
  }

  const blast = computeRecallBlastRadius(recall, devices);
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const shortTime = timestamp.slice(11, 19).replace(/:/g, '');
  const title = `MedGuard Audit Report: ${recall.recallId} (${recall.riskClass}) [${shortTime}]`;

  const deviceTableRows =
    blast.matchedDevices.length > 0
      ? blast.matchedDevices
          .map(
            (d) =>
              `<tr><td><strong>${escapeHtml(d.serialNumber)}</strong></td><td>${escapeHtml(
                d.lotNumber
              )}</td><td>${escapeHtml(d.ward)}</td><td>${escapeHtml(
                d.location
              )}</td><td>${escapeHtml(d.firmware)}</td><td><strong>${escapeHtml(
                d.status
              )}</strong></td></tr>`
          )
          .join('')
      : `<tr><td colspan="6">No local hospital devices matched this recall lot. Verified Safe.</td></tr>`;

  const storageHtml = `
    <p><strong>Privacy Certification:</strong> Zero-PHI, HIPAA-Safe by Design (tracks physical medical equipment &amp; lot numbers only — no patient records).</p>
    <h2>1. FDA Recall Executive Summary</h2>
    <table>
      <tbody>
        <tr><th>Recall ID</th><td>${escapeHtml(recall.recallId)}</td><th>FDA Notice</th><td>${escapeHtml(recall.fdaNumber)}</td></tr>
        <tr><th>FDA Risk Class</th><td><strong>${escapeHtml(recall.riskClass)}</strong></td><th>Data Source</th><td>${escapeHtml(recall.source)}</td></tr>
        <tr><th>Device Model</th><td>${escapeHtml(recall.deviceModel)}</td><th>Manufacturer</th><td>${escapeHtml(recall.manufacturer)}</td></tr>
        <tr><th>Linked Jira Ticket</th><td>${escapeHtml(issueKey || recall.linkedIssueKey || 'N/A')}</td><th>Generated (UTC)</th><td>${escapeHtml(timestamp)}</td></tr>
      </tbody>
    </table>
    <p><strong>Recall Reason:</strong> ${escapeHtml(recall.reason)}</p>
    <p><strong>Recommended Safety SOP:</strong> ${escapeHtml(recall.recommendedSop)}</p>

    <h2>2. Hospital Ward Containment Status</h2>
    <ul>
      <li><strong>Containment Progress:</strong> ${blast.containedCount} / ${blast.totalMatched} units contained (<strong>${blast.containmentPercent}%</strong>)</li>
      <li><strong>Active At-Risk Remaining:</strong> ${blast.activeAtRiskCount} unit(s)</li>
      <li><strong>Priority Wards Affected:</strong> ${escapeHtml(blast.affectedWards.join(' -> ') || 'None matched')}</li>
    </ul>

    <h2>3. Affected Biomedical Equipment Inventory</h2>
    <table>
      <thead>
        <tr><th>Serial Number</th><th>Lot Number</th><th>Ward</th><th>Location</th><th>Firmware</th><th>Status</th></tr>
      </thead>
      <tbody>${deviceTableRows}</tbody>
    </table>
    <p><em>Published automatically by MedGuard Context (Atlassian Forge).</em></p>
  `;

  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      spaceId: targetSpace.id,
      status: 'current',
      title,
      body: {
        representation: 'storage',
        value: storageHtml,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.log('Confluence publish failed:', res.status, errText);
    return {
      ok: false,
      message: `Confluence returned HTTP ${res.status}. Ensure med_labs is installed on Confluence with write permissions.`,
    };
  }

  const created = await res.json();
  const webUrl = created?._links?.webui ? `/wiki${created._links.webui}` : null;

  await appendAuditEntry(
    'PUBLISH_CONFLUENCE_REPORT',
    recall.recallId,
    `Published Confluence audit page "${created.title}" in space ${targetSpace.key} (ID: ${created.id}).`
  );

  const targetJira = issueKey || recall.linkedIssueKey;
  if (targetJira) {
    await addJiraCommentInternal(
      targetJira,
      `[MedGuard Context] Published Audit-Ready Compliance Closure Report to Confluence space "${targetSpace.name}" (${targetSpace.key}): "${created.title}" (Page ID: ${created.id}). Containment: ${blast.containmentPercent}%.`
    );
  }

  return {
    ok: true,
    pageId: created.id,
    title: created.title,
    spaceKey: targetSpace.key,
    spaceName: targetSpace.name,
    webUrl,
    containmentPercent: blast.containmentPercent,
    message: `Published Confluence audit report "${created.title}" in space ${targetSpace.key}.`,
  };
}

/**
 * Reusable ward subtask creation logic shared by UI Panel, Rovo Agent, and MCP Server.
 */
async function createWardSubtasksInternal({ issueKey, recall, devices }) {
  const issue = await fetchJiraIssueDetails(issueKey);
  const projectKey = issue?.fields?.project?.key;
  if (!projectKey) {
    return { ok: false, createdKeys: [], message: `Could not load Jira issue ${issueKey}.` };
  }

  const blast = computeRecallBlastRadius(recall, devices);
  if (blast.affectedWards.length === 0) {
    return {
      ok: false,
      createdKeys: [],
      message: `No local hospital wards matched ${recall.recallId}.`,
    };
  }

  const typeInfo = await resolveSubtaskIssueTypeId(projectKey);
  if (!typeInfo.id) {
    return {
      ok: false,
      createdKeys: [],
      message: `No valid task/subtask issue type found in project ${projectKey}.`,
    };
  }

  const createdKeys = [];
  for (const ward of blast.affectedWards) {
    const wardDevices = blast.matchedDevices.filter((d) => d.ward === ward);
    const serialSummary = wardDevices
      .map((d) => `${d.serialNumber} (${d.location} - ${d.status})`)
      .join(', ');

    const fields = {
      project: { key: projectKey },
      issuetype: { id: typeInfo.id },
      summary: `[${recall.riskClass}] Quarantine ${ward} (${wardDevices.length} unit${
        wardDevices.length === 1 ? '' : 's'
      }) - ${recall.recallId}`,
      description: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `Ward Action Required (${ward}) for ${recall.recallId} (${recall.fdaNumber}) — ${recall.deviceModel}`,
                marks: [{ type: 'strong' }],
              },
            ],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `Units to isolate: ${serialSummary}` }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `Follow SOP: ${recall.recommendedSop}` }],
          },
        ],
      },
      labels: ['medguard-ward-action', ward.toLowerCase().replace(/\s+/g, '-')],
    };

    if (typeInfo.isSubtask) {
      fields.parent = { key: issueKey };
    }

    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });

    if (res.ok) {
      const created = await res.json();
      createdKeys.push(created.key);
    } else {
      console.log(`Failed creating ward task for ${ward}:`, await res.text());
    }
  }

  if (createdKeys.length > 0) {
    await appendAuditEntry(
      'CREATE_WARD_SUBTASKS',
      issueKey,
      `Created ${createdKeys.length} ward quarantine task(s): ${createdKeys.join(', ')}.`
    );
    await addJiraCommentInternal(
      issueKey,
      `[MedGuard Context] Created ${createdKeys.length} prioritized ward quarantine task(s) (${blast.affectedWards.join(
        ' -> '
      )}): ${createdKeys.join(', ')}.`
    );
  }

  return {
    ok: createdKeys.length > 0,
    createdKeys,
    affectedWards: blast.affectedWards,
    message:
      createdKeys.length > 0
        ? `Created ${createdKeys.length} ward quarantine task(s): ${createdKeys.join(', ')}.`
        : 'No ward tasks could be created — check Jira project permissions.',
  };
}

/**
 * Reusable bulk quarantine logic shared by UI, Rovo Agent, and MCP Server.
 */
async function quarantineDevicesInternal({ recall, devices, wardFilter, issueKey }) {
  const blast = computeRecallBlastRadius(recall, devices);
  const targetMatches = blast.matchedDevices.filter((d) => {
    if (d.status !== 'ACTIVE') return false;
    if (wardFilter && String(wardFilter).trim() !== '') {
      return d.ward.toLowerCase() === String(wardFilter).trim().toLowerCase();
    }
    return true;
  });

  const targetIds = new Set(targetMatches.map((d) => d.id));
  const updatedDevices = devices.map((dev) =>
    targetIds.has(dev.id) ? { ...dev, status: 'QUARANTINED' } : dev
  );

  await kvs.set(STORAGE_KEYS.DEVICES, updatedDevices);
  const newBlast = computeRecallBlastRadius(recall, updatedDevices);

  await appendAuditEntry(
    'QUARANTINE_DEVICES',
    issueKey || recall.recallId,
    `Quarantined ${targetIds.size} unit(s) for ${recall.recallId}${
      wardFilter ? ` in ${wardFilter}` : ''
    }. Containment now ${newBlast.containmentPercent}%.`
  );

  const targetJira = issueKey || recall.linkedIssueKey;
  if (targetJira && targetIds.size > 0) {
    await addJiraCommentInternal(
      targetJira,
      `[MedGuard Context] Quarantined ${targetIds.size} active device(s) for ${recall.recallId}${
        wardFilter ? ` (${wardFilter})` : ''
      }. Containment is now ${newBlast.containmentPercent}% (${newBlast.containedCount}/${newBlast.totalMatched}).`
    );
  }

  return {
    updatedDevices,
    quarantinedNow: targetIds.size,
    newBlast,
    message: `Quarantined ${targetIds.size} active unit(s) for ${recall.recallId}. Containment: ${newBlast.containmentPercent}%.`,
  };
}

// ---------------------------------------------------------------------------
// Step 1 Resolvers: Command Center Global Page
// ---------------------------------------------------------------------------

function buildDashboardPayload(devices, recalls, audit, projects = [], statusMessage = null) {
  const enrichedRecalls = recalls.map((recall) => ({
    ...recall,
    blastRadius: computeRecallBlastRadius(recall, devices),
  }));

  const enrichedDevices = devices.map((device) => {
    const matchingRecalls = enrichedRecalls.filter((r) =>
      r.blastRadius.matchedDevices.some((md) => md.id === device.id)
    );
    const highestRisk = matchingRecalls.some((r) => r.riskClass === 'Class I')
      ? 'Class I'
      : matchingRecalls.some((r) => r.riskClass === 'Class II')
      ? 'Class II'
      : matchingRecalls.length > 0
      ? 'Class III'
      : null;

    return {
      ...device,
      matchedRecallIds: matchingRecalls.map((r) => r.recallId),
      highestRisk,
    };
  });

  const impactedDevices = enrichedDevices.filter((d) => d.matchedRecallIds.length > 0);
  const activeAtRisk = impactedDevices.filter((d) => d.status === 'ACTIVE').length;
  const containedCount = impactedDevices.filter(
    (d) => d.status === 'QUARANTINED' || d.status === 'REPLACED'
  ).length;
  const overallContainment =
    impactedDevices.length === 0
      ? 100
      : Math.round((containedCount / impactedDevices.length) * 100);

  return {
    devices: enrichedDevices,
    recalls: enrichedRecalls,
    audit,
    projects,
    metrics: {
      totalDevices: devices.length,
      totalRecalls: recalls.length,
      classICount: recalls.filter((r) => r.riskClass === 'Class I').length,
      impactedTotal: impactedDevices.length,
      activeAtRisk,
      containedCount,
      overallContainment,
    },
    statusMessage,
  };
}

resolver.define('getDashboardState', async () => {
  const [{ devices, recalls, audit }, projects] = await Promise.all([
    loadCollections(),
    fetchAccessibleJiraProjects(),
  ]);
  return buildDashboardPayload(devices, recalls, audit, projects);
});

resolver.define('getTeamworkGraphContext', async ({ context }) => {
  return queryTeamworkGraphClinicalContext(context?.accountId);
});

resolver.define('seedDemoHospital', async () => {
  const devices = getDemoDevices();
  const recalls = getDemoRecalls();
  await Promise.all([
    kvs.set(STORAGE_KEYS.DEVICES, devices),
    kvs.set(STORAGE_KEYS.RECALLS, recalls),
  ]);
  const audit = await appendAuditEntry(
    'SEED_DEMO_HOSPITAL',
    'HOSPITAL-DEMO',
    'Loaded 15 biomedical devices across ICU/ER/OR/Pediatrics and 3 FDA recalls (Zero-PHI).'
  );
  const projects = await fetchAccessibleJiraProjects();
  return buildDashboardPayload(
    devices,
    recalls,
    audit,
    projects,
    'Loaded 15 hospital devices and 3 active FDA recalls (Zero-PHI demo dataset).'
  );
});

resolver.define('syncOpenFda', async () => {
  const [{ devices, recalls }, projects] = await Promise.all([
    loadCollections(),
    fetchAccessibleJiraProjects(),
  ]);

  const syncResult = await fetchLiveOpenFdaRecalls(fetch);
  let mergedRecalls = [...recalls];

  if (syncResult.ok && syncResult.recalls.length > 0) {
    const existingIds = new Set(mergedRecalls.map((r) => r.recallId));
    const newlyAdded = syncResult.recalls.filter((r) => !existingIds.has(r.recallId));
    mergedRecalls = [...mergedRecalls, ...newlyAdded];
    await kvs.set(STORAGE_KEYS.RECALLS, mergedRecalls);
    const audit = await appendAuditEntry(
      'SYNC_OPENFDA',
      'OPENFDA-API',
      `${syncResult.message} (${newlyAdded.length} new added).`
    );
    return buildDashboardPayload(
      devices,
      mergedRecalls,
      audit,
      projects,
      `${syncResult.message} (${newlyAdded.length} new recall(s) added).`
    );
  }

  const audit = await appendAuditEntry('SYNC_OPENFDA_FALLBACK', 'OPENFDA-API', syncResult.message);
  return buildDashboardPayload(devices, mergedRecalls, audit, projects, syncResult.message);
});

resolver.define('toggleDeviceStatus', async ({ payload }) => {
  const { deviceId } = payload || {};
  const [{ devices, recalls }, projects] = await Promise.all([
    loadCollections(),
    fetchAccessibleJiraProjects(),
  ]);

  const nextStatusMap = {
    ACTIVE: 'QUARANTINED',
    QUARANTINED: 'REPLACED',
    REPLACED: 'ACTIVE',
  };

  let targetDevice = null;
  const updatedDevices = devices.map((dev) => {
    if (dev.id === deviceId) {
      const nextStatus = nextStatusMap[dev.status] || 'QUARANTINED';
      targetDevice = { ...dev, status: nextStatus };
      return targetDevice;
    }
    return dev;
  });

  if (!targetDevice) {
    const { audit } = await loadCollections();
    return buildDashboardPayload(devices, recalls, audit, projects, 'Device not found.');
  }

  await kvs.set(STORAGE_KEYS.DEVICES, updatedDevices);
  const audit = await appendAuditEntry(
    `DEVICE_${targetDevice.status}`,
    targetDevice.serialNumber,
    `${targetDevice.model} (${targetDevice.ward} - ${targetDevice.location}) marked as ${targetDevice.status}.`
  );

  return buildDashboardPayload(
    updatedDevices,
    recalls,
    audit,
    projects,
    `Updated ${targetDevice.serialNumber} (${targetDevice.ward}) -> ${targetDevice.status}.`
  );
});

resolver.define('quarantineRecallDevices', async ({ payload }) => {
  const { recallId } = payload || {};
  const [{ devices, recalls }, projects] = await Promise.all([
    loadCollections(),
    fetchAccessibleJiraProjects(),
  ]);

  const recall = recalls.find((r) => r.recallId === recallId);
  if (!recall) {
    const { audit } = await loadCollections();
    return buildDashboardPayload(devices, recalls, audit, projects, 'Recall not found.');
  }

  const res = await quarantineDevicesInternal({ recall, devices });
  const { audit } = await loadCollections();
  return buildDashboardPayload(res.updatedDevices, recalls, audit, projects, res.message);
});

resolver.define('createRecallIncident', async ({ payload }) => {
  const { recallId, projectKey } = payload || {};
  const [{ devices, recalls }, projects] = await Promise.all([
    loadCollections(),
    fetchAccessibleJiraProjects(),
  ]);

  const recall = recalls.find((r) => r.recallId === recallId);
  if (!recall) {
    const { audit } = await loadCollections();
    return buildDashboardPayload(devices, recalls, audit, projects, 'Recall not found.');
  }

  const targetProject = projectKey || projects[0]?.key;
  if (!targetProject) {
    const { audit } = await loadCollections();
    return buildDashboardPayload(
      devices,
      recalls,
      audit,
      projects,
      'No Jira project found. Please create a Jira project (e.g., MED) first.'
    );
  }

  const issueTypeId = await resolveDefaultIssueTypeId(targetProject);
  if (!issueTypeId) {
    const { audit } = await loadCollections();
    return buildDashboardPayload(
      devices,
      recalls,
      audit,
      projects,
      `Could not determine a valid issue type for project ${targetProject}.`
    );
  }

  const blast = computeRecallBlastRadius(recall, devices);
  const serialLines =
    blast.matchedDevices.length > 0
      ? blast.matchedDevices
          .map((d) => `${d.serialNumber} (${d.ward} - ${d.location}, Status: ${d.status})`)
          .join('; ')
      : 'No local hospital lot match — verification review only.';

  const issuePayload = {
    fields: {
      project: { key: targetProject },
      issuetype: { id: issueTypeId },
      summary: `[${recall.riskClass} Recall] ${recall.recallId} - ${recall.deviceModel}`,
      description: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `FDA Recall ID: ${recall.fdaNumber} (${recall.recallId}) | Risk Class: ${recall.riskClass} | Source: ${recall.source}`,
                marks: [{ type: 'strong' }],
              },
            ],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `Reason for Recall: ${recall.reason}` }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `Affected Lots: ${
                  recall.affectedLots.join(', ') || 'Model-level notice'
                } | Affected Wards: ${
                  blast.affectedWards.join(', ') || 'None matched'
                } | Impacted Units: ${blast.totalMatched} (${
                  blast.activeAtRiskCount
                } Active At Risk)`,
              },
            ],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `Matched Equipment (Zero-PHI): ${serialLines}` }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `Recommended Confluence SOP: ${recall.recommendedSop}` }],
          },
        ],
      },
      labels: ['medguard-recall', recall.recallId.toLowerCase(), 'zero-phi'],
    },
  };

  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(issuePayload),
  });

  if (!response.ok) {
    console.log('Failed to create Jira recall incident:', await response.text());
    const { audit } = await loadCollections();
    return buildDashboardPayload(
      devices,
      recalls,
      audit,
      projects,
      `Jira rejected issue creation (${response.status}). Check project permissions.`
    );
  }

  const created = await response.json();
  const updatedRecalls = recalls.map((r) =>
    r.recallId === recall.recallId ? { ...r, linkedIssueKey: created.key } : r
  );
  await kvs.set(STORAGE_KEYS.RECALLS, updatedRecalls);

  const audit = await appendAuditEntry(
    'CREATE_JIRA_INCIDENT',
    created.key,
    `Created Jira recall incident ${created.key} in ${targetProject} for ${recall.recallId} (${blast.totalMatched} unit(s)).`
  );

  return buildDashboardPayload(
    devices,
    updatedRecalls,
    audit,
    projects,
    `Created Jira recall incident ${created.key} in project ${targetProject}.`
  );
});

// ---------------------------------------------------------------------------
// Step 2 & 3 Resolvers: Jira Issue Blast-Radius Panel + Confluence Publishing
// ---------------------------------------------------------------------------

async function buildIssueContextResponse(
  issueKey,
  explicitRecallId = null,
  statusMessage = null,
  accountId = null
) {
  const [{ devices, recalls }, issue] = await Promise.all([
    loadCollections(),
    issueKey ? fetchJiraIssueDetails(issueKey) : Promise.resolve(null),
  ]);

  let matched = null;
  if (explicitRecallId) {
    matched = recalls.find((r) => r.recallId === explicitRecallId) || null;
  }
  if (!matched && issueKey) {
    matched = findMatchingRecallForIssue(issue, issueKey, recalls);
  }

  const teamworkGraph = await queryTeamworkGraphClinicalContext(accountId, matched);
  const relatedSops = teamworkGraph.connectedSops || [];

  const enrichedMatched = matched
    ? {
        ...matched,
        blastRadius: computeRecallBlastRadius(matched, devices),
      }
    : null;

  const existingSubtasks = Array.isArray(issue?.fields?.subtasks)
    ? issue.fields.subtasks.map((st) => ({
        key: st.key,
        summary: st.fields?.summary || st.key,
        status: st.fields?.status?.name || 'To Do',
      }))
    : [];

  return {
    issueKey,
    projectKey: issue?.fields?.project?.key || null,
    matchedRecall: enrichedMatched,
    relatedSops,
    teamworkGraph,
    allRecalls: recalls.map((r) => ({
      recallId: r.recallId,
      fdaNumber: r.fdaNumber,
      riskClass: r.riskClass,
      deviceModel: r.deviceModel,
    })),
    existingSubtasks,
    statusMessage,
  };
}

resolver.define('getIssueRecallContext', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  return buildIssueContextResponse(issueKey, null, null, context?.accountId);
});

resolver.define('linkRecallToIssue', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  const { recallId } = payload || {};
  const { recalls } = await loadCollections();

  const updatedRecalls = recalls.map((r) =>
    r.recallId === recallId ? { ...r, linkedIssueKey: issueKey } : r
  );
  await kvs.set(STORAGE_KEYS.RECALLS, updatedRecalls);
  await appendAuditEntry(
    'LINK_RECALL_ISSUE',
    issueKey || recallId,
    `Linked FDA recall ${recallId} to Jira issue ${issueKey}.`
  );

  return buildIssueContextResponse(
    issueKey,
    recallId,
    `Attached ${recallId} blast-radius context to ${issueKey}.`
  );
});

resolver.define('toggleIssueDeviceStatus', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  const { deviceId, recallId } = payload || {};
  const { devices } = await loadCollections();

  const nextStatusMap = {
    ACTIVE: 'QUARANTINED',
    QUARANTINED: 'REPLACED',
    REPLACED: 'ACTIVE',
  };

  let changed = null;
  const updatedDevices = devices.map((dev) => {
    if (dev.id === deviceId) {
      changed = { ...dev, status: nextStatusMap[dev.status] || 'QUARANTINED' };
      return changed;
    }
    return dev;
  });

  if (changed) {
    await kvs.set(STORAGE_KEYS.DEVICES, updatedDevices);
    await appendAuditEntry(
      `DEVICE_${changed.status}`,
      changed.serialNumber,
      `Updated via ${issueKey}: ${changed.model} (${changed.ward}) -> ${changed.status}.`
    );
  }

  return buildIssueContextResponse(
    issueKey,
    recallId,
    changed
      ? `Updated ${changed.serialNumber} (${changed.ward}) -> ${changed.status}.`
      : 'Device not found.'
  );
});

resolver.define('quarantineIssueRecallDevices', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  const { recallId } = payload || {};
  const { devices, recalls } = await loadCollections();
  const recall = recalls.find((r) => r.recallId === recallId);

  if (!recall) {
    return buildIssueContextResponse(issueKey, null, 'Recall not found.');
  }

  const res = await quarantineDevicesInternal({ recall, devices, issueKey });
  return buildIssueContextResponse(issueKey, recall.recallId, res.message);
});

resolver.define('createWardSubtasks', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  const { recallId } = payload || {};
  const { devices, recalls } = await loadCollections();
  const recall = recalls.find((r) => r.recallId === recallId);

  if (!recall || !issueKey) {
    return buildIssueContextResponse(issueKey, recallId, 'Recall or Jira issue key missing.');
  }

  const res = await createWardSubtasksInternal({ issueKey, recall, devices });
  return buildIssueContextResponse(issueKey, recall.recallId, res.message);
});

resolver.define('publishIssueComplianceReport', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key || payload?.issueKey;
  const { recallId } = payload || {};
  const { devices, recalls } = await loadCollections();
  const recall = recalls.find((r) => r.recallId === recallId);

  if (!recall) {
    return buildIssueContextResponse(issueKey, null, 'Recall not found.');
  }

  const res = await publishComplianceReportInternal({ recall, devices, issueKey });
  return buildIssueContextResponse(issueKey, recall.recallId, res.message);
});

export const handler = resolver.getDefinitions();

// ---------------------------------------------------------------------------
// Step 3: Shared Rovo Agent + Atlassian MCP (rovo:mcp) Action Handlers
// ---------------------------------------------------------------------------

async function resolveRecallFromActionPayload(payload, recalls) {
  const recallId = payload?.recallId ? String(payload.recallId).trim() : '';
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim() : '';

  if (recallId) {
    const exact = recalls.find((r) => r.recallId.toLowerCase() === recallId.toLowerCase());
    if (exact) return { recall: exact, issueKey: issueKey || exact.linkedIssueKey };
  }

  if (issueKey) {
    const issue = await fetchJiraIssueDetails(issueKey);
    const matched = findMatchingRecallForIssue(issue, issueKey, recalls);
    if (matched) return { recall: matched, issueKey };
  }

  return { recall: null, issueKey };
}

/**
 * Action 1 (GET): get-recall-blast-radius
 * Used by BOTH @MedGuard-Agent (rovo:agent) and Atlassian MCP Server (rovo:mcp).
 */
export async function rovoGetRecallBlastRadius(payload = {}) {
  const { devices, recalls } = await loadCollections();
  if (recalls.length === 0) {
    return {
      status: 'EMPTY',
      message:
        'No hospital inventory or recalls are loaded yet. Open Apps -> MedGuard Context in Jira and click "Load Hospital Demo Data".',
    };
  }

  const { recall, issueKey } = await resolveRecallFromActionPayload(payload, recalls);

  // If no specific recall or issue provided, return an executive summary of all active recalls
  if (!recall) {
    const summary = recalls.map((r) => {
      const blast = computeRecallBlastRadius(r, devices);
      return {
        recallId: r.recallId,
        fdaNumber: r.fdaNumber,
        riskClass: r.riskClass,
        deviceModel: r.deviceModel,
        affectedLots: r.affectedLots,
        totalMatchedUnits: blast.totalMatched,
        activeAtRiskUnits: blast.activeAtRiskCount,
        containmentPercent: blast.containmentPercent,
        priorityWards: blast.affectedWards,
        linkedIssueKey: r.linkedIssueKey,
      };
    });
    return {
      privacyNotice: 'Zero-PHI equipment context only.',
      totalDevicesTracked: devices.length,
      activeRecalls: summary,
    };
  }

  const blast = computeRecallBlastRadius(recall, devices);
  const teamworkGraph = await queryTeamworkGraphClinicalContext(null, recall);

  return {
    privacyNotice: 'Zero-PHI equipment context only.',
    recallId: recall.recallId,
    fdaNumber: recall.fdaNumber,
    riskClass: recall.riskClass,
    deviceModel: recall.deviceModel,
    manufacturer: recall.manufacturer,
    reason: recall.reason,
    recommendedSop: recall.recommendedSop,
    linkedIssueKey: issueKey || recall.linkedIssueKey,
    totalMatchedUnits: blast.totalMatched,
    activeAtRiskUnits: blast.activeAtRiskCount,
    containedUnits: blast.containedCount,
    containmentPercent: blast.containmentPercent,
    priorityWards: blast.affectedWards,
    matchedDevices: blast.matchedDevices.map((d) => ({
      serialNumber: d.serialNumber,
      lotNumber: d.lotNumber,
      ward: d.ward,
      location: d.location,
      firmware: d.firmware,
      status: d.status,
    })),
    matchingConfluenceSops: teamworkGraph.connectedSops,
    teamworkGraphContext: {
      connected: teamworkGraph.connected,
      graphNodesCount: teamworkGraph.graphNodesCount,
      connectedWorkItems: teamworkGraph.connectedWorkItems,
    },
  };
}

/**
 * Action 2 (UPDATE): quarantine-recall-devices
 */
export async function rovoQuarantineRecallDevices(payload = {}) {
  const { devices, recalls } = await loadCollections();
  const { recall, issueKey } = await resolveRecallFromActionPayload(payload, recalls);

  if (!recall) {
    return {
      ok: false,
      message: `Could not find matching FDA recall. Available recalls: ${recalls
        .map((r) => r.recallId)
        .join(', ')}`,
    };
  }

  const result = await quarantineDevicesInternal({
    recall,
    devices,
    wardFilter: payload?.ward,
    issueKey,
  });

  return {
    ok: true,
    recallId: recall.recallId,
    wardFilter: payload?.ward || 'ALL_AFFECTED_WARDS',
    quarantinedNow: result.quarantinedNow,
    containmentPercent: result.newBlast.containmentPercent,
    remainingActiveAtRisk: result.newBlast.activeAtRiskCount,
    message: result.message,
  };
}

/**
 * Action 3 (CREATE): create-ward-subtasks
 */
export async function rovoCreateWardSubtasks(payload = {}) {
  const { devices, recalls } = await loadCollections();
  const { recall, issueKey } = await resolveRecallFromActionPayload(payload, recalls);

  if (!issueKey) {
    return {
      ok: false,
      message: 'Please provide a Jira issueKey (e.g., MED-1) to create ward quarantine subtasks under.',
    };
  }

  if (!recall) {
    return {
      ok: false,
      message: `No recall matched issue ${issueKey}. Please specify a recallId (e.g., REC-2026-001).`,
    };
  }

  return createWardSubtasksInternal({ issueKey, recall, devices });
}

/**
 * Action 4 (CREATE): publish-compliance-report
 */
export async function rovoPublishComplianceReport(payload = {}) {
  const { devices, recalls } = await loadCollections();
  const { recall, issueKey } = await resolveRecallFromActionPayload(payload, recalls);

  if (!recall) {
    return {
      ok: false,
      message: `Could not find matching FDA recall. Available recalls: ${recalls
        .map((r) => r.recallId)
        .join(', ')}`,
    };
  }

  return publishComplianceReportInternal({
    recall,
    devices,
    issueKey,
    preferredSpaceKey: payload?.spaceKey,
  });
}
