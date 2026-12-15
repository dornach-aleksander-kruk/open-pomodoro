import { Box, Text } from "ink";

export function App() {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="red" paddingX={2}>
      <Text bold color="red">
        open-pomodoro
      </Text>
      <Text dimColor>The timer is coming soon.</Text>
    </Box>
  );
}
