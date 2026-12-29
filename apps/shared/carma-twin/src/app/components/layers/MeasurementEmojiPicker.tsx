import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data/sets/15/twitter.json";
import i18nDe from "@emoji-mart/data/i18n/de.json";

export type PickedEmoji = {
  native: string;
  unified: string;
  id: string;
};

/**
 * The emoji picker with its data, half a megabyte together. Kept in a module
 * of its own so `MeasurementSavePanel` can load it when the picker opens.
 */
const MeasurementEmojiPicker = ({
  onEmojiSelect,
}: {
  onEmojiSelect: (emoji: PickedEmoji) => void;
}) => (
  <Picker
    data={emojiData}
    i18n={i18nDe}
    set="twitter"
    theme="light"
    previewPosition="none"
    skinTonePosition="none"
    maxFrequentRows={1}
    perLine={8}
    emojiButtonSize={32}
    emojiSize={22}
    onEmojiSelect={onEmojiSelect}
  />
);

export default MeasurementEmojiPicker;
