// Editor screen: top bar, preview, timeline, toolbar and the open tool panel.
import { project } from '../../project/store';
import { panel, toast, busy } from './state';
import { Preview } from './preview/Preview';
import { Timeline } from './timeline/Timeline';
import { Toolbar } from './toolbar/Toolbar';
import { Icon } from './ui/icons';
import { addClips } from './actions';
import { SpeedPanel, VolumePanel, FramePanel, MotionPanel } from './panels/ClipPanels';
import { MenuPanel } from './panels/MenuPanel';
import { OverlayPanel } from './panels/OverlayPanel';
import { ProjectsPanel } from './panels/ProjectsPanel';
import { FilterPanel, TransitionPanel, ClipEffectPanel, AdjustPanel } from '../../features/effects/EffectPanels';
import { TextEditPanel, TextStylePanel, TextAnimPanel } from '../../features/text/TextPanels';
import { AudioVolumePanel, RecordPanel } from '../../features/audio/AudioPanels';
import { BeatPanel } from '../../features/audio/BeatPanel';
import { SfxPanel } from '../../features/audio/SfxPanel';
import { FormatPanel } from '../../features/format/FormatPanel';
import { TemplatesPanel } from '../../features/templates/TemplatesPanel';
import { ExportPanel } from '../../features/export/ExportPanel';
import { AiSettingsPanel } from '../../features/ai/AiSettingsPanel';
import { ConsentDialog } from '../../features/ai/consent';
import { CaptionsPanel } from '../../features/captions/CaptionsPanel';
import { VoicePanel } from '../../features/ai/VoicePanel';
import { AutoEditPanel } from '../../features/autoedit/AutoEditPanel';
import { ChatPanel } from '../../features/chat/ChatPanel';
import { StoragePanel } from '../../features/storage/StoragePanel';

const PANELS = {
  speed: SpeedPanel, volume: VolumePanel, frame: FramePanel, filter: FilterPanel, transition: TransitionPanel,
  'text-edit': TextEditPanel, 'text-style': TextStylePanel, 'text-anim': TextAnimPanel,
  'audio-volume': AudioVolumePanel, record: RecordPanel, export: ExportPanel, menu: MenuPanel,
  'ai-settings': AiSettingsPanel, captions: CaptionsPanel, voice: VoicePanel, 'auto-edit': AutoEditPanel, chat: ChatPanel, storage: StoragePanel, motion: MotionPanel, effect: ClipEffectPanel, overlay: OverlayPanel, projects: ProjectsPanel, adjust: AdjustPanel, beats: BeatPanel, sfx: SfxPanel, format: FormatPanel, templates: TemplatesPanel,
} as const;

export function App() {
  const Open = panel.value ? PANELS[panel.value] : null;
  const empty = project.value.clips.length === 0;
  return (
    <div class="editor">
      <header class="topbar">
        <button class="icon-btn" aria-label="תפריט" onClick={() => (panel.value = 'menu')}><Icon name="menu" /></button>
        <button class="proj-name" onClick={() => (panel.value = 'projects')} aria-label="הפרויקטים שלי">{project.value.name}</button>
        <span class="grow" />
        <button class="res-chip" disabled={empty} aria-label="איכות הייצוא" onClick={() => (panel.value = 'export')}>
          {project.value.format ?? '9:16'} · 1080p<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
        </button>
        <button class="export-btn" disabled={empty} onClick={() => (panel.value = 'export')}>
          <Icon name="export" size={16} /> ייצוא
        </button>
      </header>
      <Preview />
      {empty
        ? <div class="empty"><button class="btn-primary big" onClick={() => void addClips()}><Icon name="add" /> הוספת קליפים</button>
            <p class="note">בחר קליפים מהתמונות או מהקבצים. הם לא יוצאים מהטלפון.</p></div>
        : <div class={Open ? 'timeline-hidden' : ''}><Timeline onAdd={() => void addClips()} /></div>}
      {Open ? <Open /> : <Toolbar />}
      {busy.value && <div class="busy" role="status"><span class="spinner" />{busy.value}</div>}
      {toast.value && <div class="toast" role="status">{toast.value}</div>}
      <ConsentDialog />
    </div>
  );
}
