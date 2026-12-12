import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { CalculationRecord, useAttendance } from '@/context/AttendanceContext';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ATTENDANCE_TARGET = 75;

function formatHours(value: number) {
  return Number(value.toFixed(2)).toString();
}

function parseHours(value: string) {
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function formatTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AttendanceScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    heldHours,
    attendedHours,
    calculationHistory,
    isReady,
    storageError,
    recordCalculation,
    clearCalculationHistory,
  } = useAttendance();
  const [heldInput, setHeldInput] = useState('');
  const [attendedInput, setAttendedInput] = useState('');
  const [formError, setFormError] = useState('');
  const inputsChanged = useRef(false);
  const styles = createStyles(colors);

  useFocusEffect(
    useCallback(() => {
      if (!inputsChanged.current) {
        setHeldInput(heldHours > 0 ? formatHours(heldHours) : '');
        setAttendedInput(
          heldHours > 0 || attendedHours > 0 ? formatHours(attendedHours) : '',
        );
      }
    }, [heldHours, attendedHours]),
  );

  const attendancePercent =
    heldHours > 0 ? (attendedHours / heldHours) * 100 : 0;
  const onTarget =
    heldHours > 0 && attendancePercent >= ATTENDANCE_TARGET;
  const safeToMiss =
    heldHours > 0 && onTarget
      ? Math.max(0, attendedHours / (ATTENDANCE_TARGET / 100) - heldHours)
      : 0;
  const hoursToTarget =
    heldHours > 0 && !onTarget
      ? Math.max(
          0,
          ((ATTENDANCE_TARGET / 100) * heldHours - attendedHours) /
            (1 - ATTENDANCE_TARGET / 100),
        )
      : 0;

  const calculate = async () => {
    const held = parseHours(heldInput);
    const attended = parseHours(attendedInput);
    if (held === null || attended === null) {
      setFormError('Enter both hour amounts to calculate your attendance.');
      return;
    }
    if (held <= 0) {
      setFormError('Classes held must be more than 0 hours.');
      return;
    }
    if (attended > held) {
      setFormError('Hours attended cannot be greater than hours held.');
      return;
    }
    recordCalculation(held, attended);
    inputsChanged.current = false;
    setFormError('');
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const clearFields = () => {
    setHeldInput('');
    setAttendedInput('');
    setFormError('');
    inputsChanged.current = true;
  };

  const confirmClearHistory = () => {
    if (calculationHistory.length === 0) return;
    Alert.alert(
      'Clear calculation history?',
      'This removes saved calculations but keeps your current attendance and planned classes.',
      [
        { text: 'Keep history', style: 'cancel' },
        {
          text: 'Clear history',
          style: 'destructive',
          onPress: clearCalculationHistory,
        },
      ],
    );
  };

  if (!isReady) {
    return (
      <View style={[styles.loading, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.loadingText}>Loading your attendance…</Text>
      </View>
    );
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Platform.OS === 'web' ? 67 : insets.top + 20,
          paddingBottom: Platform.OS === 'web' ? 112 : insets.bottom + 112,
        },
      ]}
      bottomOffset={30}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>ATTENDANCE CALCULATOR</Text>
          <Text style={styles.title}>Your attendance</Text>
        </View>
        <View style={styles.targetChip}>
          <View style={styles.targetDot} />
          <Text style={styles.targetText}>75% target</Text>
        </View>
      </View>

      {storageError ? (
        <View style={styles.errorBanner}>
          <Feather name="alert-circle" size={16} color={colors.destructive} />
          <Text style={styles.errorText}>{storageError}</Text>
        </View>
      ) : null}

      <View style={styles.calculatorCard}>
        <View style={styles.calculatorHeading}>
          <View style={styles.calculatorIcon}>
            <Feather name="grid" size={17} color={colors.primary} />
          </View>
          <View style={styles.calculatorHeadingText}>
            <Text style={styles.calculatorTitle}>Enter your class hours</Text>
            <Text style={styles.calculatorSubtitle}>
              Use hours, including decimals if needed.
            </Text>
          </View>
        </View>

        <View style={styles.inputsRow}>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>CLASSES HELD</Text>
            <View style={styles.inputWrap}>
              <TextInput
                value={heldInput}
                onChangeText={(value) => {
                  inputsChanged.current = true;
                  setHeldInput(value);
                }}
                keyboardType="decimal-pad"
                placeholder="e.g. 40"
                placeholderTextColor={colors.mutedForeground}
                style={styles.input}
                accessibilityLabel="Classes held in hours"
                testID="held-hours-input"
              />
              <Text style={styles.unitLabel}>hrs</Text>
            </View>
          </View>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>CLASSES ATTENDED</Text>
            <View style={styles.inputWrap}>
              <TextInput
                value={attendedInput}
                onChangeText={(value) => {
                  inputsChanged.current = true;
                  setAttendedInput(value);
                }}
                keyboardType="decimal-pad"
                placeholder="e.g. 32"
                placeholderTextColor={colors.mutedForeground}
                style={styles.input}
                accessibilityLabel="Classes attended in hours"
                testID="attended-hours-input"
              />
              <Text style={styles.unitLabel}>hrs</Text>
            </View>
          </View>
        </View>

        {formError ? (
          <View style={styles.formErrorRow}>
            <Feather name="alert-circle" size={15} color={colors.destructive} />
            <Text style={styles.formError}>{formError}</Text>
          </View>
        ) : null}

        <View style={styles.formActions}>
          <Pressable
            onPress={calculate}
            style={({ pressed }) => [
              styles.calculateButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            testID="calculate-attendance"
          >
            <Feather name="percent" size={17} color={colors.primaryForeground} />
            <Text style={styles.calculateText}>Calculate attendance</Text>
          </Pressable>
          <Pressable
            onPress={clearFields}
            style={({ pressed }) => [
              styles.clearFieldsButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Clear calculator fields"
            testID="clear-fields"
          >
            <Feather name="x" size={17} color={colors.mutedForeground} />
            <Text style={styles.clearFieldsText}>Clear</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.resultCard}>
        <View style={styles.resultTopline}>
          <Text style={styles.resultEyebrow}>CURRENT RESULT</Text>
          <View
            style={[
              styles.resultStatus,
              heldHours === 0
                ? styles.statusNeutral
                : onTarget
                  ? styles.statusGood
                  : styles.statusWarning,
            ]}
          >
            <Text
              style={[
                styles.resultStatusText,
                heldHours === 0
                  ? styles.statusNeutralText
                  : onTarget
                    ? styles.statusGoodText
                    : styles.statusWarningText,
              ]}
            >
              {heldHours === 0
                ? 'Ready to calculate'
                : onTarget
                  ? 'On track'
                  : 'Below 75%'}
            </Text>
          </View>
        </View>
        <View style={styles.percentageRow}>
          <Text style={styles.percentage}>
            {heldHours > 0 ? attendancePercent.toFixed(1) : '—'}
          </Text>
          {heldHours > 0 ? <Text style={styles.percentSign}>%</Text> : null}
        </View>
        <View style={styles.progressTrack}>
          {heldHours > 0 ? (
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(attendancePercent, 100)}%` },
                !onTarget ? styles.progressWarning : null,
              ]}
            />
          ) : null}
          <View style={styles.targetMarker} />
        </View>
        <View style={styles.resultFooter}>
          <Text style={styles.resultCaption}>
            {heldHours > 0
              ? `${formatHours(attendedHours)} of ${formatHours(heldHours)} hours attended`
              : 'Your calculated result will appear here'}
          </Text>
          {heldHours > 0 ? (
            <Text style={styles.markerLabel}>75%</Text>
          ) : null}
        </View>
      </View>

      <View
        style={[
          styles.adviceCard,
          heldHours > 0 && onTarget
            ? styles.adviceGood
            : heldHours > 0
              ? styles.adviceCareful
              : styles.adviceNeutral,
        ]}
      >
        <View style={styles.adviceIcon}>
          <Feather
            name={
              heldHours === 0
                ? 'info'
                : onTarget
                  ? 'check-circle'
                  : 'trending-up'
            }
            size={18}
            color={
              heldHours === 0
                ? colors.primary
                : onTarget
                  ? colors.primary
                  : colors.accentForeground
            }
          />
        </View>
        <View style={styles.adviceCopy}>
          <Text style={styles.adviceTitle}>
            {heldHours === 0
              ? 'Enter your hours to begin'
              : onTarget
                ? `${formatHours(safeToMiss)} hours you can miss`
                : `${formatHours(hoursToTarget)} hours to attend`}
          </Text>
          <Text style={styles.adviceDescription}>
            {heldHours === 0
              ? 'Find out how many hours you can miss or need to attend.'
              : onTarget
                ? 'You can miss this many more hours and stay at or above 75%.'
                : 'Attend these hours without missing another class to reach 75%.'}
          </Text>
        </View>
      </View>

      <View style={styles.historyHeader}>
        <View>
          <Text style={styles.sectionTitle}>Recent calculations</Text>
          <Text style={styles.sectionSubtitle}>
            {calculationHistory.length} of 15 saved
          </Text>
        </View>
        <Pressable
          onPress={confirmClearHistory}
          disabled={calculationHistory.length === 0}
          style={({ pressed }) => [
            styles.clearHistoryButton,
            calculationHistory.length === 0 && styles.clearHistoryDisabled,
            pressed && calculationHistory.length > 0 && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Clear calculation history"
          testID="clear-history"
        >
          <Feather
            name="trash-2"
            size={14}
            color={
              calculationHistory.length === 0
                ? colors.mutedForeground
                : colors.destructive
            }
          />
          <Text
            style={[
              styles.clearHistoryText,
              calculationHistory.length === 0 && styles.clearHistoryDisabledText,
            ]}
          >
            Clear history
          </Text>
        </Pressable>
      </View>

      {calculationHistory.length > 0 ? (
        <View style={styles.historyList}>
          {calculationHistory.map((record, index) => (
            <HistoryRow
              key={record.id}
              record={record}
              index={index}
              styles={styles}
              colors={colors}
            />
          ))}
        </View>
      ) : (
        <View style={styles.emptyHistory}>
          <View style={styles.emptyHistoryIcon}>
            <Feather name="clock" size={18} color={colors.primary} />
          </View>
          <View style={styles.emptyHistoryCopy}>
            <Text style={styles.emptyHistoryTitle}>No calculations yet</Text>
            <Text style={styles.emptyHistoryDescription}>
              Each result you calculate is saved here, up to the last 15.
            </Text>
          </View>
        </View>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}

function HistoryRow({
  record,
  index,
  styles,
  colors,
}: {
  record: CalculationRecord;
  index: number;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useColors>;
}) {
  const onTarget = record.attendancePercent >= ATTENDANCE_TARGET;
  const result =
    record.heldHours > 0
      ? onTarget
        ? `${formatHours(record.safeToMissHours)}h safe to miss`
        : `${formatHours(record.hoursToTarget)}h to attend`
      : 'Enter class hours to calculate';

  return (
    <View style={styles.historyItem}>
      <View
        style={[
          styles.historyNumber,
          onTarget ? styles.historyNumberGood : styles.historyNumberCareful,
        ]}
      >
        <Text
          style={[
            styles.historyPercent,
            onTarget ? styles.historyPercentGood : styles.historyPercentCareful,
          ]}
        >
          {record.heldHours > 0
            ? `${record.attendancePercent.toFixed(1)}%`
            : '—'}
        </Text>
      </View>
      <View style={styles.historyDetails}>
        <View style={styles.historyTitleRow}>
          <Text style={styles.historyResult} numberOfLines={1}>
            {result}
          </Text>
          {index === 0 ? (
            <View style={styles.latestTag}>
              <Text style={styles.latestText}>LATEST</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.historyHours}>
          {formatHours(record.attendedHours)} of {formatHours(record.heldHours)} hours
        </Text>
        <Text style={styles.historyDate}>{formatTimestamp(record.createdAt)}</Text>
      </View>
      <Feather
        name={onTarget ? 'check' : 'arrow-up-right'}
        size={16}
        color={onTarget ? colors.primary : colors.accentForeground}
      />
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: {
      paddingHorizontal: 20,
      gap: 15,
    },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      gap: 12,
    },
    loadingText: {
      color: colors.mutedForeground,
      fontSize: 14,
      fontFamily: 'Inter_400Regular',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      marginBottom: 1,
    },
    eyebrow: {
      fontSize: 10,
      letterSpacing: 1.35,
      fontFamily: 'Inter_600SemiBold',
      color: colors.mutedForeground,
      marginBottom: 5,
    },
    title: {
      fontSize: 27,
      lineHeight: 33,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
      letterSpacing: -0.7,
    },
    targetChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      borderRadius: 30,
      backgroundColor: colors.secondary,
      paddingVertical: 8,
      paddingHorizontal: 11,
      marginBottom: 3,
    },
    targetDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    targetText: {
      color: colors.secondaryForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    errorBanner: {
      flexDirection: 'row',
      gap: 9,
      alignItems: 'center',
      backgroundColor: colors.accent,
      borderRadius: 13,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    errorText: {
      color: colors.accentForeground,
      fontSize: 12,
      lineHeight: 17,
      flex: 1,
      fontFamily: 'Inter_400Regular',
    },
    calculatorCard: {
      backgroundColor: colors.card,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 14,
    },
    calculatorHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
    },
    calculatorIcon: {
      width: 35,
      height: 35,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    calculatorHeadingText: { flex: 1, gap: 2 },
    calculatorTitle: {
      fontSize: 14,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
    },
    calculatorSubtitle: {
      fontSize: 11,
      color: colors.mutedForeground,
      fontFamily: 'Inter_400Regular',
    },
    inputsRow: { flexDirection: 'row', gap: 10 },
    inputField: { flex: 1, gap: 7, minWidth: 0 },
    inputLabel: {
      color: colors.mutedForeground,
      fontSize: 9,
      lineHeight: 12,
      letterSpacing: 0.45,
      fontFamily: 'Inter_600SemiBold',
    },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 13,
      backgroundColor: colors.background,
      paddingHorizontal: 11,
    },
    input: {
      flex: 1,
      minWidth: 0,
      paddingVertical: 12,
      color: colors.foreground,
      fontSize: 15,
      fontFamily: 'Inter_600SemiBold',
    },
    unitLabel: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
    },
    formErrorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginTop: -4,
    },
    formError: {
      flex: 1,
      color: colors.destructive,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_500Medium',
    },
    formActions: { flexDirection: 'row', gap: 9 },
    calculateButton: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      paddingVertical: 13,
      borderRadius: 13,
    },
    calculateText: {
      color: colors.primaryForeground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    clearFieldsButton: {
      minWidth: 78,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.muted,
      paddingVertical: 12,
      paddingHorizontal: 10,
      borderRadius: 13,
    },
    clearFieldsText: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    resultCard: {
      backgroundColor: colors.primary,
      borderRadius: 23,
      paddingHorizontal: 19,
      paddingVertical: 18,
      overflow: 'hidden',
    },
    resultTopline: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    resultEyebrow: {
      color: colors.secondary,
      fontSize: 10,
      letterSpacing: 1.2,
      fontFamily: 'Inter_600SemiBold',
    },
    resultStatus: {
      borderRadius: 20,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    statusNeutral: { backgroundColor: colors.secondary },
    statusGood: { backgroundColor: colors.secondary },
    statusWarning: { backgroundColor: colors.accent },
    resultStatusText: { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
    statusNeutralText: { color: colors.secondaryForeground },
    statusGoodText: { color: colors.primary },
    statusWarningText: { color: colors.accentForeground },
    percentageRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 9,
      marginBottom: 13,
    },
    percentage: {
      fontSize: 48,
      lineHeight: 55,
      letterSpacing: -1.9,
      color: colors.primaryForeground,
      fontFamily: 'Inter_700Bold',
    },
    percentSign: {
      fontSize: 22,
      lineHeight: 31,
      color: colors.secondary,
      fontFamily: 'Inter_600SemiBold',
      marginTop: 4,
      marginLeft: 3,
    },
    progressTrack: {
      position: 'relative',
      height: 8,
      borderRadius: 5,
      backgroundColor: colors.secondaryForeground,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 5,
      backgroundColor: colors.primaryForeground,
    },
    progressWarning: { backgroundColor: colors.accentForeground },
    targetMarker: {
      position: 'absolute',
      left: '75%',
      top: -2,
      height: 12,
      width: 2,
      backgroundColor: colors.primaryForeground,
      opacity: 0.95,
    },
    resultFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    resultCaption: {
      flex: 1,
      color: colors.secondary,
      fontSize: 11,
      fontFamily: 'Inter_400Regular',
    },
    markerLabel: {
      color: colors.primaryForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    adviceCard: {
      flexDirection: 'row',
      gap: 12,
      padding: 14,
      borderRadius: 18,
      borderWidth: 1,
    },
    adviceGood: {
      backgroundColor: colors.secondary,
      borderColor: colors.border,
    },
    adviceCareful: {
      backgroundColor: colors.accent,
      borderColor: colors.border,
    },
    adviceNeutral: {
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    adviceIcon: {
      width: 33,
      height: 33,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.card,
    },
    adviceCopy: { flex: 1, paddingTop: 1 },
    adviceTitle: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
      marginBottom: 3,
    },
    adviceDescription: {
      fontSize: 11,
      lineHeight: 16,
      color: colors.mutedForeground,
      fontFamily: 'Inter_400Regular',
    },
    historyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 3,
    },
    sectionTitle: {
      fontSize: 16,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
    },
    sectionSubtitle: {
      fontSize: 11,
      color: colors.mutedForeground,
      marginTop: 3,
      fontFamily: 'Inter_400Regular',
    },
    clearHistoryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 9,
      paddingHorizontal: 9,
      borderRadius: 11,
      backgroundColor: colors.accent,
    },
    clearHistoryDisabled: { backgroundColor: colors.muted },
    clearHistoryText: {
      color: colors.destructive,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    clearHistoryDisabledText: { color: colors.mutedForeground },
    historyList: { gap: 8 },
    historyItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    historyNumber: {
      width: 54,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
    },
    historyNumberGood: { backgroundColor: colors.secondary },
    historyNumberCareful: { backgroundColor: colors.accent },
    historyPercent: { fontSize: 12, fontFamily: 'Inter_700Bold' },
    historyPercentGood: { color: colors.primary },
    historyPercentCareful: { color: colors.accentForeground },
    historyDetails: { flex: 1, minWidth: 0, gap: 2 },
    historyTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    historyResult: {
      flexShrink: 1,
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    latestTag: {
      backgroundColor: colors.secondary,
      borderRadius: 5,
      paddingHorizontal: 5,
      paddingVertical: 3,
    },
    latestText: {
      color: colors.primary,
      fontSize: 7,
      letterSpacing: 0.5,
      fontFamily: 'Inter_700Bold',
    },
    historyHours: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: 'Inter_400Regular',
    },
    historyDate: {
      color: colors.mutedForeground,
      fontSize: 9,
      fontFamily: 'Inter_400Regular',
    },
    emptyHistory: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 14,
    },
    emptyHistoryIcon: {
      width: 37,
      height: 37,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.secondary,
    },
    emptyHistoryCopy: { flex: 1, gap: 3 },
    emptyHistoryTitle: {
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    emptyHistoryDescription: {
      color: colors.mutedForeground,
      fontSize: 10,
      lineHeight: 15,
      fontFamily: 'Inter_400Regular',
    },
    pressed: { opacity: 0.74 },
  });
}