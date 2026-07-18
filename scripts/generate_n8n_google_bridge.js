import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'integrations', 'n8n_google_workspace_cloud_bridge.json');
const workflow = JSON.parse(fs.readFileSync(target, 'utf8'));
const prepare = workflow.nodes.find((node) => node.name === 'Prepare Cloud Request');
const operationSwitch = workflow.nodes.find((node) => node.name === 'Operation Switch');
const calendarCreate = workflow.nodes.find((node) => node.name === 'Google Calendar Create');
const driveSearch = workflow.nodes.find((node) => node.name === 'Google Drive Search Folder');
const docsCreate = workflow.nodes.find((node) => node.name === 'Google Docs Create Live');
const gmailDraft = workflow.nodes.find((node) => node.name === 'Gmail Create Draft');
if (!prepare || !operationSwitch || !calendarCreate || !driveSearch || !docsCreate || !gmailDraft) throw new Error('Google Bridge base incompleto');

prepare.parameters.jsCode = prepare.parameters.jsCode
  .replace(
    /const routeMap = \{[^\n]+\};/,
    'const routeMap = { drive_search_folder: 0, drive_create_folder: 1, drive_upload_text: 2, drive_update_text: 3, docs_create_live: 4, calendar_list: 5, calendar_create: 6, gmail_create_draft: 7, gmail_send_message: 8, calendar_delete: 9, drive_list: 10, gmail_list: 11, docs_trash: 12, drive_trash: 13 };',
  )
  .replace(
    /const routeIndex = Object\.prototype\.hasOwnProperty\.call\(routeMap, operation\) \? routeMap\[operation\] : \d+;/,
    'const routeIndex = Object.prototype.hasOwnProperty.call(routeMap, operation) ? routeMap[operation] : 14;',
  );
operationSwitch.parameters.numberOutputs = 15;

function id(name) {
  const hex = crypto.createHash('sha256').update(`aester-google-bridge:${name}`).digest('hex').slice(0, 32).split('');
  hex[12] = '4';
  hex[16] = ['8', '9', 'a', 'b'][parseInt(hex[16], 16) % 4];
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

const deleteNode = {
  parameters: {
    resource: 'event',
    operation: 'delete',
    calendar: { mode: 'list', value: 'primary', cachedResultName: 'Primary' },
    eventId: '={{ $json.eventId }}',
    options: { sendUpdates: 'none' },
  },
  type: 'n8n-nodes-base.googleCalendar',
  typeVersion: calendarCreate.typeVersion,
  position: [20, 600],
  id: id('Google Calendar Delete'),
  name: 'Google Calendar Delete',
  credentials: calendarCreate.credentials,
};
const normalizeNode = {
  parameters: {
    jsCode: 'const req = $node["Prepare Cloud Request"].json; const result = $input.first()?.json || {}; return [{ json: { ok: true, operation: req.operation, eventId: req.eventId || "", deleted: true, raw: result } }];',
  },
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [340, 600],
  id: id('Normalize Calendar Delete'),
  name: 'Normalize Calendar Delete',
};
const driveListNode = {
  parameters: {
    authentication: 'oAuth2',
    resource: 'file',
    operation: 'list',
    useQueryString: true,
    queryString: '={{ $json.query || "trashed = false" }}',
    returnAll: false,
    limit: '={{ $json.limit || 20 }}',
    options: {},
  },
  type: 'n8n-nodes-base.googleDrive',
  typeVersion: driveSearch.typeVersion,
  position: [20, 720],
  id: id('Google Drive List'),
  name: 'Google Drive List',
  credentials: driveSearch.credentials,
  alwaysOutputData: true,
};
const normalizeDriveListNode = {
  parameters: {
    jsCode: 'const req = $node["Prepare Cloud Request"].json; const files = $input.all().map((item) => item.json).filter((item) => item && item.id); return [{ json: { ok: true, operation: req.operation, files, count: files.length } }];',
  },
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [340, 720],
  id: id('Normalize Drive List'),
  name: 'Normalize Drive List',
};
const gmailListNode = {
  parameters: {
    authentication: 'oAuth2',
    resource: 'message',
    operation: 'getAll',
    returnAll: false,
    limit: '={{ $json.limit || 10 }}',
    simple: true,
    filters: { q: '={{ $json.query || "in:inbox" }}', readStatus: 'both' },
    options: {},
  },
  type: 'n8n-nodes-base.gmail',
  typeVersion: gmailDraft.typeVersion,
  position: [20, 840],
  id: id('Gmail List'),
  name: 'Gmail List',
  credentials: gmailDraft.credentials,
  alwaysOutputData: true,
};
const normalizeGmailListNode = {
  parameters: {
    jsCode: 'const req = $node["Prepare Cloud Request"].json; const messages = $input.all().map((item) => item.json).filter((item) => item && (item.id || item.messageId || item.threadId)); return [{ json: { ok: true, operation: req.operation, messages, count: messages.length } }];',
  },
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [340, 840],
  id: id('Normalize Gmail List'),
  name: 'Normalize Gmail List',
};
const docsTrashNode = {
  parameters: {
    method: 'PATCH',
    url: '={{ "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(String($json.fileId || "")) + "?fields=id%2Ctrashed" }}',
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleDocsOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ ({ trashed: true }) }}',
    options: { timeout: 10000, response: { response: { neverError: true, responseFormat: 'json' } } },
  },
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.4,
  position: [20, 960],
  id: id('Google Docs Move to Trash'),
  name: 'Google Docs Move to Trash',
  credentials: docsCreate.credentials,
  onError: 'continueRegularOutput',
};
const normalizeDocsTrashNode = {
  parameters: {
    jsCode: 'const req = $node["Prepare Cloud Request"].json; const file = $input.first()?.json || {}; const fileId = file.id || req.fileId || ""; const trashed = file.trashed === true; return [{ json: { ok: Boolean(fileId) && trashed, operation: req.operation, fileId, id: fileId, trashed, raw: file } }];',
  },
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [340, 960],
  id: id('Normalize Docs Trash'),
  name: 'Normalize Docs Trash',
};
const driveTrashNode = {
  parameters: {
    method: 'PATCH',
    url: '={{ "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(String($json.fileId || "")) + "?fields=id%2Ctrashed" }}',
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleDriveOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ ({ trashed: true }) }}',
    options: { timeout: 10000, response: { response: { neverError: true, responseFormat: 'json' } } },
  },
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.4,
  position: [20, 1080],
  id: id('Google Drive Move to Trash'),
  name: 'Google Drive Move to Trash',
  credentials: driveSearch.credentials,
  onError: 'continueRegularOutput',
};
const normalizeDriveTrashNode = {
  parameters: {
    jsCode: 'const req = $node["Prepare Cloud Request"].json; const file = $input.first()?.json || {}; const fileId = file.id || req.fileId || ""; const trashed = file.trashed === true; return [{ json: { ok: Boolean(fileId) && trashed, operation: req.operation, fileId, id: fileId, trashed, raw: file } }];',
  },
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [340, 1080],
  id: id('Normalize Drive Trash'),
  name: 'Normalize Drive Trash',
};
const generatedNames = [
  'Google Calendar Delete', 'Normalize Calendar Delete',
  'Google Drive List', 'Normalize Drive List',
  'Gmail List', 'Normalize Gmail List',
  'Google Docs Move to Trash', 'Normalize Docs Trash',
  'Google Drive Move to Trash', 'Normalize Drive Trash',
];
workflow.nodes = workflow.nodes
  .filter((node) => !generatedNames.includes(node.name))
  .concat(
    deleteNode,
    normalizeNode,
    driveListNode,
    normalizeDriveListNode,
    gmailListNode,
    normalizeGmailListNode,
    docsTrashNode,
    normalizeDocsTrashNode,
    driveTrashNode,
    normalizeDriveTrashNode,
  );
const routeNodes = [
  'Google Drive Search Folder',
  'Google Drive Create Folder',
  'Google Drive Upload Text',
  'Google Drive Update Text Metadata',
  'Google Docs Create Live',
  'Google Calendar List',
  'Google Calendar Create',
  'Gmail Create Draft',
  'Gmail Send Message',
  'Google Calendar Delete',
  'Google Drive List',
  'Gmail List',
  'Google Docs Move to Trash',
  'Google Drive Move to Trash',
  'Unknown Operation',
];
workflow.connections['Operation Switch'].main = routeNodes.map((node) => [{ node, type: 'main', index: 0 }]);
workflow.connections['Google Calendar Delete'] = { main: [[{ node: 'Normalize Calendar Delete', type: 'main', index: 0 }]] };
workflow.connections['Normalize Calendar Delete'] = { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] };
workflow.connections['Google Drive List'] = { main: [[{ node: 'Normalize Drive List', type: 'main', index: 0 }]] };
workflow.connections['Normalize Drive List'] = { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] };
workflow.connections['Gmail List'] = { main: [[{ node: 'Normalize Gmail List', type: 'main', index: 0 }]] };
workflow.connections['Normalize Gmail List'] = { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] };
workflow.connections['Google Docs Move to Trash'] = { main: [[{ node: 'Normalize Docs Trash', type: 'main', index: 0 }]] };
workflow.connections['Normalize Docs Trash'] = { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] };
workflow.connections['Google Drive Move to Trash'] = { main: [[{ node: 'Normalize Drive Trash', type: 'main', index: 0 }]] };
workflow.connections['Normalize Drive Trash'] = { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] };
workflow.id = 'AesterGoogleWorkspaceCloudBridge_f43a3d8b0c';
workflow.name = 'Aester Google Workspace Cloud Bridge';
workflow.active = false;
workflow.settings = { ...(workflow.settings || {}), executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'all', saveManualExecutions: false };
workflow.meta = { ...(workflow.meta || {}), aesterGoogleBridge: true, supportsCalendarDelete: true, supportsReadOperations: true, supportsReversibleTrash: true };
delete workflow.activeVersionId;
delete workflow.versionId;
fs.writeFileSync(target, `${JSON.stringify(workflow, null, 2)}\n`, 'utf8');
console.log(`Generated ${target}`);
