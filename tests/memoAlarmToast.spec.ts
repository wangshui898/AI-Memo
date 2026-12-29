import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'vue/compiler-sfc';

const filename = resolve(process.cwd(), 'src/views/MemoHomeView.vue');
const source = readFileSync(filename, 'utf8');
const { descriptor } = parse(source, { filename });
const template = descriptor.template?.content ?? '';
const script = descriptor.scriptSetup?.content ?? '';
const styles = descriptor.styles.map((style) => style.content).join('\n');

describe('expired memo alarm feedback', () => {
  it('mounts the toast on body so a WebView page containing block cannot put it back into document flow', () => {
    const portals = [...template.matchAll(/<Teleport\s+to="body">([\s\S]*?)<\/Teleport>/g)].map((match) => match[1] ?? '');
    const portal = portals.find((content) => content.includes('alarm-toast')) ?? '';

    expect(portal).toMatch(/<Transition\s+name="alarm-toast">[\s\S]*class="alarm-toast"[\s\S]*<\/Transition>/);
    expect(template.match(/class="alarm-toast"/g)).toHaveLength(1);
    expect(styles).toMatch(/\.alarm-toast\s*\{[^}]*position:\s*fixed/);
  });

  it('returns the expired feedback directly without entering the layout error banner path', () => {
    const handler = script.match(/async function toggleAlarm\([\s\S]*?\n\}/)?.[0] ?? '';

    expect(handler).toMatch(/const isPast = scheduledAt !== null && scheduledAt <= Date\.now\(\)[\s\S]*showAlarmToast\(PAST_ALARM_MESSAGE\);[\s\S]*return;/);
    expect(handler).toMatch(/catch \(cause\)[\s\S]*showAlarmToast\(message\)/);
    expect(handler).not.toContain('memoStore.error = message');
  });
});
