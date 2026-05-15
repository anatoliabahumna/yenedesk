import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/components/use-theme'
import AiPanel from './settings/AiPanel'
import BackupPanel from './settings/BackupPanel'
import CorePanel from './settings/CorePanel'
import SecurityPanel from './settings/SecurityPanel'
import TelegramPanel from './settings/TelegramPanel'
import WeatherPanel from './settings/WeatherPanel'
import { SETTINGS_SECTIONS } from './settings/constants'

export default function Settings() {
  const { theme, toggleTheme } = useTheme()
  const [activeSection, setActiveSection] = useState('workspace')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Workspace preferences, capture infrastructure, and security controls."
        actions={
          <>
            <SegmentedControl items={SETTINGS_SECTIONS} value={activeSection} onChange={setActiveSection} />
            <Button onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              Toggle Theme
            </Button>
          </>
        }
      />

      {activeSection === 'workspace' ? <WeatherPanel theme={theme} /> : null}
      {activeSection === 'core' ? <CorePanel /> : null}
      {activeSection === 'backups' ? <BackupPanel /> : null}
      {activeSection === 'integrations' ? (
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <AiPanel />
          <TelegramPanel />
        </div>
      ) : null}
      {activeSection === 'security' ? <SecurityPanel /> : null}
    </div>
  )
}
