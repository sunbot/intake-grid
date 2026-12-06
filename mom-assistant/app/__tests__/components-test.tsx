import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Speech from 'expo-speech';
import { StyleSheet } from 'react-native';

import {
  AmountSummary,
  Button,
  InsuranceExplanation,
  OriginalText,
  ScamWarningView,
  SenderCheck,
  StepList,
} from '@/components';
import { AppText } from '@/components/AppText';
import { ko } from '@/copy/ko';
import { TextScaleProvider } from '@/design/text-scale';
import { layout } from '@/design/tokens';
import { sampleCapabilities, sampleInsuranceBill, sampleScamWarning } from '@/domain/sample-data';

const noop = () => {};

type JsonNode = { props?: Record<string, unknown>; children?: (JsonNode | string)[] | null };

/** Text content and accessibility labels in document order. */
function documentOrder(tree: unknown): string[] {
  const out: string[] = [];
  const walk = (node: JsonNode | string | null | undefined) => {
    if (node == null) return;
    if (typeof node === 'string') {
      out.push(node);
      return;
    }
    const label = node.props?.accessibilityLabel;
    if (typeof label === 'string') out.push(label);
    node.children?.forEach(walk);
  };
  (Array.isArray(tree) ? tree : [tree]).forEach(walk);
  return out;
}

function expectInOrder(items: string[], expected: string[]) {
  const positions = expected.map((e) => items.indexOf(e));
  expect(positions.map((p, i) => [expected[i], p >= 0])).toEqual(expected.map((e) => [e, true]));
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
}

describe('OriginalText', () => {
  it('is collapsed by default and expands on press', async () => {
    await render(<OriginalText text="Confirm here: track-delivery-now.com" />);
    expect(screen.queryByTestId('original-text')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: ko.source.original }));
    const text = screen.getByTestId('original-text');
    expect(text.props.dataDetectorType).toBe('none');
    expect(text.props.selectable).toBe(false);
    expect(text.props.onPress).toBeUndefined();
  });
});

describe('SenderCheck', () => {
  it('never claims authenticity from AI assessment alone', async () => {
    await render(<SenderCheck verification="ai_assessment_only" source={sampleInsuranceBill.source} />);
    expect(screen.queryByText(/^진짜/)).toBeNull();
    expect(screen.getByText(ko.sender.notVerified)).toBeTruthy();
  });

  it('shows the spec wording only for independent verification', async () => {
    await render(<SenderCheck verification="independently_verified" source={sampleInsuranceBill.source} />);
    expect(screen.getByText('진짜 USAA 이메일이에요')).toBeTruthy();
  });
});

describe('AmountSummary', () => {
  it('shows unknown amounts as unknown, never as $0', async () => {
    await render(<AmountSummary amountDueNowCents={null} dueDate={null} paymentStatus="unknown" />);
    expect(screen.getAllByText(ko.insurance.unknownAmount).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/\$0/)).toBeNull();
  });

  it('shows the six-month premium only as reference, and no annual premium when unknown', async () => {
    await render(
      <AmountSummary
        amountDueNowCents={14218}
        dueDate="2026-12-15"
        paymentStatus="autopay_enabled"
        sixMonthPremiumCents={200400}
        annualPremiumCents={null}
      />,
    );
    expect(screen.getByText('$142.18')).toBeTruthy();
    expect(screen.getByText('6개월 보험료 $2,004.00 (참고용)')).toBeTruthy();
    expect(screen.queryByText(/연간 보험료/)).toBeNull();
    expect(screen.getByText(ko.status.autopayEnabled)).toBeTruthy();
  });
});

describe('StepList', () => {
  it('numbers outstanding steps instead of checking them off', async () => {
    await render(<StepList steps={['첫째', '둘째']} />);
    expect(screen.getByLabelText('1. 첫째')).toBeTruthy();
    expect(screen.getByLabelText('2. 둘째')).toBeTruthy();
  });
});

describe('Button', () => {
  it('meets the primary height and exposes its Korean label', async () => {
    await render(<Button label={ko.actions.listen} onPress={noop} />);
    const button = screen.getByRole('button', { name: ko.actions.listen });
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(layout.primaryButtonHeight);
  });
});

describe('AppText scaling', () => {
  it('scales font size and line height together at 200%', async () => {
    await render(
      <TextScaleProvider scale={2}>
        <AppText>내일 병원에 가세요.</AppText>
      </TextScaleProvider>,
    );
    const style = StyleSheet.flatten(screen.getByText('내일 병원에 가세요.').props.style);
    expect(style).toMatchObject({ fontSize: 56, lineHeight: 84 });
  });
});

describe('InsuranceExplanation (screen 2)', () => {
  it('follows the spec explanation order and limits main actions', async () => {
    await render(
      <InsuranceExplanation
        bill={sampleInsuranceBill}
        capabilities={sampleCapabilities}
        onBack={noop}
        onAskMore={noop}
      />,
    );
    expectInOrder(documentOrder(screen.toJSON()), [
      'USAA 자동차 보험 청구서예요. 지금 따로 하실 일은 없어요.',
      '출처: USAA 이메일, 11월 28일',
      ko.insurance.amountDueNow,
      ko.insurance.whatToDo,
      ko.insurance.whatIsIt,
      ko.insurance.whyItMatters,
      ko.source.original,
      ko.actions.listen,
      ko.actions.askMore,
    ]);

    expect(screen.queryByText(/^진짜/)).toBeNull();
    expect(screen.getByText('출처: USAA 이메일, 11월 28일')).toBeTruthy();
    expect(screen.queryByTestId('original-text')).toBeNull();

    const buttons = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(buttons).toEqual([ko.nav.back, ko.source.original, ko.actions.listen, ko.actions.askMore]);
  });

  it('reads aloud in Korean at the slower rate', async () => {
    await render(
      <InsuranceExplanation
        bill={sampleInsuranceBill}
        capabilities={sampleCapabilities}
        onBack={noop}
        onAskMore={noop}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: ko.actions.listen }));
    expect(Speech.speak).toHaveBeenCalledWith(
      expect.stringMatching(/^USAA 자동차 보험 청구서예요/),
      expect.objectContaining({ language: 'ko-KR', rate: 0.85 }),
    );
    expect(screen.getByRole('button', { name: ko.actions.pause })).toBeTruthy();
    expect(screen.getByRole('button', { name: ko.actions.replay })).toBeTruthy();
  });
});

describe('ScamWarningView (screen 3)', () => {
  it('puts protective instructions before reasons and leads with the protective action', async () => {
    await render(<ScamWarningView warning={sampleScamWarning} onBack={noop} onCheckWithFamily={noop} />);
    expectInOrder(documentOrder(screen.toJSON()), [
      sampleScamWarning.headline,
      ko.scam.doNot,
      ko.scam.whatToDo,
      ko.scam.why,
      ko.source.original,
    ]);
    expect(screen.getByLabelText('위험도 높음')).toBeTruthy();

    const buttons = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(buttons.slice(-2)).toEqual([ko.actions.checkWithFamily, ko.actions.listen]);
    expect(screen.queryByTestId('original-text')).toBeNull();
  });
});
