import SecurityPanel from './SecurityPanel'
import WeatherPanel from './WeatherPanel'

export function WorkspacePanel({ density, onDensityChange, theme, onThemeChange }) {
  return (
    <div className="space-y-6">
      <WeatherPanel
        density={density}
        onDensityChange={onDensityChange}
        theme={theme}
        onThemeChange={onThemeChange}
      />
      <SecurityPanel />
    </div>
  )
}

export default WorkspacePanel
