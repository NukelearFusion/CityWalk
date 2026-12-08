import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type TextInputKeyPressEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requestAiRoute, type AiTurn } from '@/api/ai';
import { BuildingProgress } from '@/components/ai/building-progress';
import { RouteTicket } from '@/components/route-ticket';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useSelectedCity } from '@/context/city';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { isHovered } from '@/lib/interaction';
import { PLANNED_ROUTE_HREF } from '@/lib/plan-copy';
import { useTheme, type CategoryKey } from '@/theme';
import type { GeneratedRoute } from '@/types/api';

type Message =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'assistant'; text: string; chips?: string[]; route?: GeneratedRoute }
  | { id: number; role: 'error' };

const LINE_HEIGHT = 22;
const MAX_LINES = 4;

/** Message keys; unique for the lifetime of the app, which is all a key needs. */
let lastMessageId = 0;
const newId = () => (lastMessageId += 1);

/** Outlined chip that sends its label: examples and quick replies. */
function ChoiceChip({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={(state) => ({
        alignSelf: 'flex-start',
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.sm,
        borderWidth: theme.borders.base,
        borderColor: theme.colors.text,
        backgroundColor:
          isHovered(state) || state.pressed ? theme.colors.background : theme.colors.surface,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}

/**
 * AI mode: describe a walk in your own words, answer a question or two, get a
 * route. Opened from Home's field (its text arrives as `q`) or the AI tab.
 */
export default function AiModeScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { city } = useSelectedCity();
  const { preferences, showPlan } = usePlan();

  // Text typed on Home's field arrives as the first message.
  const [opening] = useState(() => q?.trim() ?? '');
  const [messages, setMessages] = useState<Message[]>(() =>
    opening ? [{ id: newId(), role: 'user', text: opening }] : [],
  );
  const [draft, setDraft] = useState('');
  const [inputHeight, setInputHeight] = useState(LINE_HEIGHT);
  const [pending, setPending] = useState(Boolean(opening));
  const opened = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const ask = async (text: string, earlier: Message[]) => {
    const history: AiTurn[] = earlier.flatMap((message) =>
      message.role === 'error' ? [] : [{ role: message.role, text: message.text }],
    );
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const answer = await requestAiRoute(
        {
          message: text,
          history,
          city: city?.id ?? '',
          preferences: preferences.categoryIds.length
            ? {
                categoryIds: preferences.categoryIds,
                budgetPln: preferences.budgetPln,
                maxMinutes: preferences.maxMinutes,
                walkingIntensity: preferences.walkingIntensity,
              }
            : undefined,
        },
        controller.signal,
      );
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: 'assistant',
          text: answer.text,
          chips: answer.chips,
          route: answer.type === 'route' ? answer.route : undefined,
        },
      ]);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setMessages((current) => [...current, { id: newId(), role: 'error' }]);
    } finally {
      if (abort.current === controller) setPending(false);
    }
  };

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || pending) return;
    const earlier = messages;
    setMessages([...earlier, { id: newId(), role: 'user', text }]);
    setDraft('');
    setInputHeight(LINE_HEIGHT);
    setPending(true);
    void ask(text, earlier);
  };

  const retry = () => {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    if (!lastUser || lastUser.role !== 'user' || pending) return;
    const index = messages.lastIndexOf(lastUser);
    const earlier = messages.slice(0, index);
    // Drop the failure notice and ask again with the same message.
    setMessages(messages.filter((message) => message.role !== 'error'));
    setPending(true);
    void ask(
      lastUser.text,
      earlier.filter((message) => message.role !== 'error'),
    );
  };

  // Answer the message the screen was opened with, once.
  useEffect(() => {
    if (opened.current || !opening) return;
    opened.current = true;
    void ask(opening, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const openRoute = (route: GeneratedRoute) => {
    showPlan(route);
    router.push(PLANNED_ROUTE_HREF);
  };

  const onKeyPress = (event: TextInputKeyPressEvent) => {
    // Web: Enter sends, Shift+Enter starts a new line. Phones use the button.
    const native = event.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & {
      shiftKey?: boolean;
    };
    if (Platform.OS === 'web' && native.key === 'Enter' && !native.shiftKey) {
      event.preventDefault();
      send(draft);
    }
  };

  const lastAssistant = [...messages].reverse().find((message) => message.role !== 'user');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.colors.background }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          paddingTop: insets.top + theme.spacing.lg,
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing.md,
        }}
      >
        <IconButton icon="close" size={40} accessibilityLabel={t.ai.close} onPress={close} />
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
          {t.ai.title}
        </Text>
        {city ? (
          <View
            style={{
              minHeight: 36,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.md,
              borderWidth: theme.borders.base,
              borderColor: theme.colors.text,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Text variant="bodyStrong">{city.name}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: theme.spacing.xl,
          paddingVertical: theme.spacing.lg,
          gap: theme.spacing.lg,
        }}
      >
        {messages.length === 0 && !pending ? (
          <View style={{ gap: theme.spacing.lg }}>
            <Text variant="body" style={{ fontSize: 17, lineHeight: 25 }}>
              {t.ai.intro}
            </Text>
            <View style={{ gap: theme.spacing.ms }}>
              {t.ai.examples.map((example) => (
                <ChoiceChip
                  key={example}
                  label={example}
                  disabled={pending}
                  onPress={() => send(example)}
                />
              ))}
            </View>
          </View>
        ) : null}

        {messages.map((message) => {
          if (message.role === 'user') {
            return (
              <View
                key={message.id}
                accessible
                accessibilityLabel={`${t.ai.you}: ${message.text}`}
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '85%',
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.md,
                  backgroundColor: theme.colors.text,
                }}
              >
                <Text variant="body" style={{ color: theme.colors.onAccent }}>
                  {message.text}
                </Text>
              </View>
            );
          }

          if (message.role === 'error') {
            return (
              <View
                key={message.id}
                style={{ alignSelf: 'flex-start', maxWidth: '85%', gap: theme.spacing.md }}
              >
                <View
                  accessibilityRole="alert"
                  style={{
                    paddingHorizontal: theme.spacing.lg,
                    paddingVertical: theme.spacing.md,
                    backgroundColor: theme.colors.surface,
                    borderWidth: theme.borders.base,
                    borderColor: theme.colors.text,
                  }}
                >
                  <Text variant="body">{t.ai.error}</Text>
                </View>
                {message === lastAssistant ? (
                  <Button
                    label={t.ai.retry}
                    variant="secondary"
                    icon="refresh"
                    onPress={retry}
                    disabled={pending}
                  />
                ) : null}
              </View>
            );
          }

          const isLatest = message === lastAssistant;
          return (
            <View key={message.id} style={{ alignSelf: 'stretch', gap: theme.spacing.md }}>
              <View
                accessible
                accessibilityLabel={`${t.ai.assistant}: ${message.text}`}
                style={{
                  alignSelf: 'flex-start',
                  maxWidth: '85%',
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.md,
                  backgroundColor: theme.colors.surface,
                  borderWidth: theme.borders.base,
                  borderColor: theme.colors.text,
                }}
              >
                <Text variant="body">{message.text}</Text>
              </View>

              {message.route ? (
                <View style={{ gap: theme.spacing.ms }} accessibilityLabel={t.ai.routeCard}>
                  <RouteTicket
                    title={message.route.title}
                    stopCategories={message.route.stops.map(
                      ({ place }) => place.categoryIds[0] as CategoryKey | undefined,
                    )}
                    durationMinutes={message.route.statistics.totalDurationMinutes}
                    distanceMeters={message.route.statistics.distanceMeters}
                    costPln={message.route.statistics.estimatedCostPln}
                  />
                  <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                    <Button
                      label={t.ai.openRoute}
                      onPress={() => openRoute(message.route!)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label={t.ai.change}
                      variant="secondary"
                      onPress={() => input.current?.focus()}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : null}

              {isLatest && !message.route && message.chips?.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                  {message.chips.map((label) => (
                    <ChoiceChip
                      key={label}
                      label={label}
                      disabled={pending}
                      onPress={() => send(label)}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}

        {pending ? <BuildingProgress label={t.ai.building} /> : null}
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.md,
          paddingBottom: Math.max(insets.bottom, theme.spacing.lg),
          borderTopWidth: theme.borders.base,
          borderTopColor: theme.colors.text,
          backgroundColor: theme.colors.background,
        }}
      >
        <TextInput
          ref={input}
          value={draft}
          onChangeText={setDraft}
          onKeyPress={onKeyPress}
          multiline
          placeholder={t.ai.placeholder}
          placeholderTextColor={theme.colors.textMuted}
          accessibilityLabel={t.ai.placeholder}
          onContentSizeChange={(event) =>
            setInputHeight(
              Math.min(
                LINE_HEIGHT * MAX_LINES,
                Math.max(LINE_HEIGHT, event.nativeEvent.contentSize.height),
              ),
            )
          }
          style={{
            flex: 1,
            minHeight: 48,
            height: inputHeight + 24,
            maxHeight: LINE_HEIGHT * MAX_LINES + 24,
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.md,
            borderWidth: theme.borders.base,
            borderColor: theme.colors.text,
            backgroundColor: theme.colors.surface,
            color: theme.colors.text,
            fontFamily: theme.fonts.regular,
            fontSize: 15,
            lineHeight: LINE_HEIGHT,
            textAlignVertical: 'top',
          }}
        />
        <Pressable
          onPress={() => send(draft)}
          disabled={pending || !draft.trim()}
          accessibilityRole="button"
          accessibilityLabel={t.ai.send}
          accessibilityState={{ disabled: pending || !draft.trim() }}
          style={(state) => ({
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              state.pressed || isHovered(state) ? theme.colors.accentPressed : theme.colors.text,
            opacity: pending || !draft.trim() ? 0.45 : 1,
          })}
        >
          <Ionicons name="arrow-up" size={22} color={theme.colors.onAccent} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
