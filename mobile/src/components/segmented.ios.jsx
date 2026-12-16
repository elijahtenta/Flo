import { Host } from '@expo/ui';
import { Picker, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

// The system segmented control. `options` is a list of { label }; `index` is the chosen one.
export function Segmented({ options, index, onChange, label }) {
  return (
    <Host matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }}>
      <Picker label={label} selection={index} onSelectionChange={onChange} modifiers={[pickerStyle('segmented')]}>
        {options.map((option, i) => (
          <Text key={option.label} modifiers={[tag(i)]}>
            {option.label}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
