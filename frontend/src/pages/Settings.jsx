import { useState } from 'react'
import { Masthead } from '@/components/app/Masthead'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Surface } from '@/components/ui/surface'
import { useTheme } from '@/components/use-theme'
import AiPanel from './settings/AiPanel'
import BackupPanel from './settings/BackupPanel'
import CorePanel from './settings/CorePanel'
import TelegramPanel from './settings/TelegramPanel'
import WorkspacePanel from './settings/WorkspacePanel'
import { SETTINGS_SECTIONS } from './settings/constants'

export default function Settings() {
  const { density, setDensity, theme, setTheme } = useTheme()
  const [activeSection, setActiveSection] = useState('workspace')

  return (
    <div className="space-y-5">
      <Masthead
        module="settings"
        kicker="Workspace"
        title="Settings"
        artifact={(
          <div className="grid min-w-52 gap-2 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Theme</span>
              <span className="font-data capitalize text-foreground">{theme}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Density</span>
              <span className="font-data capitalize text-foreground">{density}</span>
            </div>
          </div>
        )}
      >
        Workspace preferences, capture infrastructure, and security controls.
      </Masthead>

      <Surface className="p-2">
        <SegmentedControl items={SETTINGS_SECTIONS} value={activeSection} onChange={setActiveSection} />
      </Surface>

      {activeSection === 'workspace' ? (
        <WorkspacePanel
          density={density}
          onDensityChange={setDensity}
          theme={theme}
          onThemeChange={setTheme}
        />
      ) : null}
      {activeSection === 'core' ? <CorePanel /> : null}
      {activeSection === 'backups' ? <BackupPanel /> : null}
      {activeSection === 'integrations' ? (
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <AiPanel />
          <TelegramPanel />
        </div>
      ) : null}
    </div>
  )
}
