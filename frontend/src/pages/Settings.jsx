import { useState } from 'react'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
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
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Workspace preferences, capture infrastructure, and security controls."
        actions={
          <SegmentedControl items={SETTINGS_SECTIONS} value={activeSection} onChange={setActiveSection} />
        }
      />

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
