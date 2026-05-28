import { useState } from 'react'
import { Masthead } from '@/components/app/Masthead'
import { useAuth } from '@/components/AuthProvider'
import { SegmentedControl, SegmentedPanel } from '@/components/app/SegmentedControl'
import { Surface } from '@/components/ui/surface'
import { useTheme } from '@/components/use-theme'
import AiPanel from './settings/AiPanel'
import CorePanel from './settings/CorePanel'
import OperationsPanel from './settings/OperationsPanel'
import TelegramPanel from './settings/TelegramPanel'
import WorkspacePanel from './settings/WorkspacePanel'
import { SETTINGS_SECTIONS } from './settings/constants'

export default function Settings() {
  const { theme, setTheme } = useTheme()
  const { logout } = useAuth()
  const [activeSection, setActiveSection] = useState('workspace')

  return (
    <div className="space-y-5">
      <Masthead
        module="settings"
        kicker="Workspace"
        title="Settings"
        artifact={<span className="yd-meta">Private cloud workspace</span>}
      >
        Workspace preferences, capture infrastructure, and security controls.
      </Masthead>

      <Surface className="p-2">
        <SegmentedControl
          items={SETTINGS_SECTIONS}
          value={activeSection}
          onChange={setActiveSection}
          label="Settings sections"
          semantic="tabs"
          idPrefix="settings-section"
        />
      </Surface>

      <SegmentedPanel idPrefix="settings-section" value={activeSection}>
        {activeSection === 'workspace' ? (
        <WorkspacePanel
          theme={theme}
          onThemeChange={setTheme}
        />
        ) : null}
        {activeSection === 'core' ? <CorePanel /> : null}
        {activeSection === 'integrations' ? (
          <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
            <AiPanel />
            <TelegramPanel />
          </div>
        ) : null}
        {activeSection === 'operations' ? <OperationsPanel onAccountDeleted={logout} /> : null}
      </SegmentedPanel>
    </div>
  )
}
