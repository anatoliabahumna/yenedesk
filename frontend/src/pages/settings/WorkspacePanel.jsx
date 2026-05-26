import SecurityPanel from './SecurityPanel'
import WeatherPanel from './WeatherPanel'

export function WorkspacePanel({ theme, onThemeChange }) {
  return (
    <div className="space-y-6">
      <WeatherPanel
        theme={theme}
        onThemeChange={onThemeChange}
      />
      <SecurityPanel />
    </div>
  )
}

export default WorkspacePanel
