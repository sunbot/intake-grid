import TextRecognition from '@react-native-ml-kit/text-recognition';
import { rowsFromPieces } from './rows';

/**
 * Text in a label photo, recognised on the phone by Google ML Kit (bundled model: free, offline; the photo never leaves
 * the phone). Lines are put back into label rows so "Total Fat 8g" and its "10%" arrive together.
 */
export async function recognizeLabelText(uri: string): Promise<string> {
  const result = await TextRecognition.recognize(uri);
  return rowsFromPieces(result.blocks.flatMap((b) => b.lines.map((l) => ({ text: l.text, frame: l.frame, cornerPoints: l.cornerPoints }))));
}
