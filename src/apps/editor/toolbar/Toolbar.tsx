// Bottom toolbar. Its tools change with what is selected (nothing, a clip, a text or an audio item).
import { selection, panel, select, fitQueue, type Panel } from '../state';
import { Icon } from '../ui/icons';
import { addClips, addLayer, addMusic, addText, deleteSelected, duplicateSelected, freezeFrame, removeSilences, replaceClip, splitAtPlayhead, toggleMirror } from '../actions';
import { extractAudio, reduceNoise, reverseSelected, toggleKeyframe } from '../clip-actions';
import { change, project } from '../../../project/store';

interface Tool { icon: string; label: string; run: () => void }
const open = (p: Panel) => () => { panel.value = panel.value === p ? null : p; };

function rootTools(): Tool[] {
  return [
    { icon: 'add', label: 'קליפים', run: () => void addClips() },
    { icon: 'split', label: 'פיצול', run: splitAtPlayhead },
    { icon: 'magic', label: 'עריכה אוטומטית', run: open('auto-edit') },
    { icon: 'template', label: 'תבניות', run: open('templates') },
    { icon: 'chat', label: 'צ׳אט', run: open('chat') },
    { icon: 'captions', label: 'כתוביות', run: open('captions') },
    { icon: 'text', label: 'טקסט', run: () => { addText(); panel.value = 'text-edit'; } },
    { icon: 'music', label: 'מוזיקה', run: () => void addMusic() },
    { icon: 'layer', label: 'שכבה', run: () => void addLayer() },
    { icon: 'mic', label: 'הקלטת קול', run: open('record') },
    { icon: 'voice', label: 'קול AI', run: open('voice') },
    { icon: 'sfx', label: 'אפקטים קוליים', run: open('sfx') },
    { icon: 'frame', label: 'פורמט', run: () => { fitQueue.value = null; open('format')(); } },
    { icon: 'filter', label: 'פילטר לכולם', run: open('filter') },
    { icon: 'silence', label: 'הסר שתיקות', run: () => void removeSilences(true) },
  ];
}

function clipTools(): Tool[] {
  return [
    { icon: 'split', label: 'פיצול', run: splitAtPlayhead },
    { icon: 'silence', label: 'הסר שתיקות', run: () => void removeSilences(false) },
    { icon: 'speed', label: 'מהירות', run: open('speed') },
    { icon: 'volume', label: 'עוצמה', run: open('volume') },
    { icon: 'frame', label: 'מסגור', run: open('frame') },
    { icon: 'keyframe', label: 'קייפריים', run: toggleKeyframe },
    { icon: 'motion', label: 'תנועה', run: open('motion') },
    { icon: 'sparkle', label: 'אפקט', run: open('effect') },
    { icon: 'filter', label: 'פילטר', run: open('filter') },
    { icon: 'adjust', label: 'התאמה', run: open('adjust') },
    { icon: 'freeze', label: 'עצירת תמונה', run: freezeFrame },
    { icon: 'mirror', label: 'מראה', run: toggleMirror },
    { icon: 'replace', label: 'החלפה', run: () => void replaceClip() },
    { icon: 'reverse', label: 'הפוך', run: () => void reverseSelected() },
    { icon: 'extract', label: 'חילוץ קול', run: extractAudio },
    { icon: 'denoise', label: 'הפחתת רעשים', run: () => void reduceNoise() },
    { icon: 'duplicate', label: 'שכפול', run: duplicateSelected },
    { icon: 'trash', label: 'מחיקה', run: deleteSelected },
  ];
}

function textTools(): Tool[] {
  return [
    { icon: 'edit', label: 'עריכה', run: open('text-edit') },
    { icon: 'split', label: 'פיצול', run: splitAtPlayhead },
    { icon: 'style', label: 'סגנון', run: open('text-style') },
    { icon: 'anim', label: 'אנימציה', run: open('text-anim') },
    { icon: 'keyframe', label: 'קייפריים', run: toggleKeyframe },
    { icon: 'duplicate', label: 'שכפול', run: duplicateSelected },
    { icon: 'trash', label: 'מחיקה', run: deleteSelected },
  ];
}

function audioTools(): Tool[] {
  const id = selection.value?.id;
  const item = project.value.audio.find((a) => a.id === id);
  return [
    { icon: 'split', label: 'פיצול', run: splitAtPlayhead },
    { icon: 'volume', label: 'עוצמה', run: open('audio-volume') },
    { icon: 'denoise', label: 'הפחתת רעשים', run: () => void reduceNoise() },
    ...(item?.kind === 'music' ? [{ icon: 'beat', label: 'סנכרון לקצב', run: open('beats') }] : []),
    {
      icon: 'music', label: item?.start === 0 ? 'התחלה: 0' : 'להתחלה',
      run: () => change((p) => { const a = p.audio.find((x) => x.id === id); if (a) a.start = 0; }),
    },
    { icon: 'trash', label: 'מחיקה', run: deleteSelected },
  ];
}

export function Toolbar() {
  const s = selection.value;
  const tools = !s ? rootTools() : s.kind === 'clip' ? clipTools() : s.kind === 'text' ? textTools() : s.kind === 'overlay' ? overlayTools() : audioTools();
  return (
    <nav class="toolbar" aria-label="כלים">
      {s && (
        <button class="tool back" onClick={() => select(null)} aria-label="סגור בחירה">
          <Icon name="close" /><span>סגור</span>
        </button>
      )}
      <div class="tools-scroll">
        {tools.map((t) => (
          <button key={t.label} class="tool" onClick={t.run}><Icon name={t.icon} /><span>{t.label}</span></button>
        ))}
      </div>
    </nav>
  );
}

function overlayTools(): Tool[] {
  return [
    { icon: 'split', label: 'פיצול', run: splitAtPlayhead },
    { icon: 'frame', label: 'גודל ומיקום', run: open('overlay') },
    { icon: 'keyframe', label: 'קייפריים', run: toggleKeyframe },
    { icon: 'trash', label: 'מחיקה', run: deleteSelected },
  ];
}
