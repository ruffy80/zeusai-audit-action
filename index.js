'use strict';

const fs = require('fs');

const API_BASE = 'https://zeusai.pro';
const COMMENT_MARKER = '<!-- zeusai-ai-readiness-audit-comment -->';

function getInput(name, fallback = '') {
  const key = 'INPUT_' + String(name).replace(/ /g, '_').toUpperCase();
  const val = process.env[key];
  return val != null && String(val).trim() !== '' ? String(val).trim() : fallback;
}

function setOutput(name, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (!outFile) return;
  fs.appendFileSync(outFile, `${name}=${String(value).replace(/[\r\n]/g, ' ')}\n`);
}

function normalizeUrl(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
}

async function upsertPrComment({ token, repo, prNumber, body }) {
  if (!token || !repo || !prNumber) return;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'zeusai-audit-action/1.0.0',
    'Content-Type': 'application/json',
  };
  try {
    const listRes = await fetch(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=50`, { headers });
    if (!listRes.ok) return;
    const comments = await listRes.json();
    const existing = Array.isArray(comments)
      ? comments.find((c) => c && typeof c.body === 'string' && c.body.includes(COMMENT_MARKER))
      : null;
    if (existing && existing.id) {
      await fetch(`https://api.github.com/repos/${repo}/issues/comments/${existing.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ body }),
      });
    } else {
      await fetch(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ body }),
      });
    }
  } catch (err) {
    console.log(`Skipping PR comment (token may lack pull-requests:write): ${err.message}`);
  }
}

async function main() {
  const targetUrl = normalizeUrl(getInput('url'));
  if (!targetUrl) {
    console.error('::error::Input "url" is required.');
    process.exit(1);
  }
  const minScore = Math.max(0, Math.min(100, Number(getInput('min-score', '0')) || 0));
  const shouldComment = getInput('comment-pr', 'true').toLowerCase() !== 'false';
  const competitorUrl = getInput('competitor-url', '');
  const token = getInput('github-token', process.env.GITHUB_TOKEN || '');

  const res = await fetch(`${API_BASE}/api/magnet/instant-audit-teaser`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'zeusai-audit-action/1.0.0' },
    body: JSON.stringify({ url: targetUrl }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    console.error(`::error::ZeusAI audit failed (${res.status}): ${JSON.stringify(data)}`);
    process.exit(1);
  }

  const host = String(data.host || targetUrl.replace(/^https?:\/\//i, '').split('/')[0]);
  const score = Number(data.liveScore != null ? data.liveScore : (data.score || 0));
  const checks = Array.isArray(data.checks) ? data.checks : [];
  const passed = checks.filter((c) => c && c.pass).length;
  const total = checks.length || 12;
  const reportUrl = `${API_BASE}/audit/${encodeURIComponent(host)}`;
  const badgeUrl = `${API_BASE}/badge/${encodeURIComponent(host)}.svg`;
  const compHost = competitorUrl ? competitorUrl.replace(/^https?:\/\//i, '').split('/')[0] : '';
  const battleUrl = compHost
    ? `${API_BASE}/vs/${encodeURIComponent(`${host}-vs-${compHost}`)}`
    : `${API_BASE}/vs/${encodeURIComponent(`zeusai.pro-vs-${host}`)}`;

  setOutput('score', score);
  setOutput('passed', passed);
  setOutput('report-url', reportUrl);
  setOutput('badge-url', badgeUrl);

  const rows = checks
    .map((c) => `| ${c.label || c.id} | ${c.pass ? 'PASS' : 'GAP'} | ${c.pass ? 'OK' : (c.fix || 'Needs remediation')} |`)
    .join('\n');

  const md = [
    COMMENT_MARKER,
    `## ZeusAI AI-Readiness Report — \`${host}\` (${score}/100 · ${passed}/${total})`,
    '',
    `[![ZeusAI AI-Readiness ${score}/100](${badgeUrl})](${reportUrl})`,
    '',
    '| 12-Point Signal | Status | Action |',
    '| :--- | :--- | :--- |',
    rows,
    '',
    `- Full Scorecard: ${reportUrl}`,
    `- Free \`/llms.txt\` Generator: ${API_BASE}/tools/llms-txt-generator`,
    `- Head-to-Head Benchmark: ${battleUrl}`,
    `- Terminal CLI: \`npx zeusai-audit ${host}\``,
  ].join('\n');

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  }
  console.log(md);

  if (shouldComment && process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH)) {
    try {
      const evt = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
      const prNumber = evt && evt.pull_request && evt.pull_request.number;
      if (prNumber && process.env.GITHUB_REPOSITORY) {
        await upsertPrComment({ token, repo: process.env.GITHUB_REPOSITORY, prNumber, body: md });
      }
    } catch (_) {}
  }

  if (minScore > 0 && score < minScore) {
    console.error(`::error::AI-Readiness score ${score}/100 is below min-score (${minScore}). Report: ${reportUrl}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`::error::${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
