import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  StyleSheet,
} from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import {
  ClassSession,
  SessionStatus,
  useAttendance,
} from '@/context/AttendanceContext';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatHours(value: number) {
  return Number(value.toFixed(2)).toString();
}

function parseDateKey(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function displayDate(value: string) {
  const date = parseDateKey(value);
  if (value === localDateKey(new Date())) return 'Today';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function PlannerScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    sessions,
    heldHours,
    attendedHours,
    examDate,
    isReady,
    storageError,
    setExamDate,
    addSubjectSessions,
    setPlannedBunk,
    setSessionStatus,
    updateSessionDetails,
    removeSession,
  } = useAttendance();
  const [showForm, setShowForm] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [previousHeldInput, setPreviousHeldInput] = useState('0');
  const [previousAttendedInput, setPreviousAttendedInput] = useState('0');
  const [selectedClassDates, setSelectedClassDates] = useState<string[]>([]);
  const [hoursByDate, setHoursByDate] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [calendarTarget, setCalendarTarget] = useState<
    'exam' | 'classes' | 'edit-class' | null
  >(null);
  const [filter, setFilter] = useState<'planned' | 'logged'>('planned');
  const [expandedSubjectId, setExpandedSubjectId] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editHoursInput, setEditHoursInput] = useState('');
  const [editError, setEditError] = useState('');
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<string | null>(
    null,
  );
  const styles = createStyles(colors);

  const today = localDateKey(new Date());
  const sortedSessions = useMemo(
    () =>
      [...sessions].sort((a, b) =>
        filter === 'planned'
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date),
      ),
    [sessions, filter],
  );
  const visibleSessions = sortedSessions.filter((session) =>
    filter === 'planned'
      ? session.status === 'scheduled'
      : session.status !== 'scheduled',
  );
  const subjectGroups = (() => {
    const groups = new Map<
      string,
      { subjectId: string; title: string; sessions: ClassSession[] }
    >();
    for (const session of visibleSessions) {
      let group = groups.get(session.subjectId);
      if (!group) {
        group = {
          subjectId: session.subjectId,
          title: session.title,
          sessions: [],
        };
        groups.set(session.subjectId, group);
      }
      group.sessions.push(session);
    }
    return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title));
  })();
  const editingSession = sessions.find((session) => session.id === editingSessionId);
  const plannedHours = sessions
    .filter((session) => session.status === 'scheduled')
    .reduce((total, session) => total + session.hours, 0);
  const forecastSessions = examDate
    ? sessions.filter(
        (session) =>
          session.status === 'scheduled' &&
          session.date <= examDate,
      )
    : [];
  const forecastClassHours = forecastSessions.reduce(
    (total, session) => total + session.hours,
    0,
  );
  const plannedBunkHours = forecastSessions
    .filter((session) => session.plannedBunk)
    .reduce((total, session) => total + session.hours, 0);
  const hoursAvailableToAttend = forecastSessions
    .filter((session) => session.date >= today && !session.plannedBunk)
    .reduce((total, session) => total + session.hours, 0);
  const overdueSessions = forecastSessions.filter(
    (session) => session.date < today,
  );
  const overdueHours = overdueSessions.reduce(
    (total, session) => total + session.hours,
    0,
  );
  const hoursToAttend =
    examDate && forecastSessions.length > 0
      ? Math.max(0, 0.75 * (heldHours + forecastClassHours) - attendedHours)
      : 0;
  const bunkPlanShortfall = Math.max(0, hoursToAttend - hoursAvailableToAttend);
  const projectedAttendance =
    heldHours + forecastClassHours > 0
      ? ((attendedHours + hoursAvailableToAttend) /
          (heldHours + forecastClassHours)) *
        100
      : 0;
  const subjectForecasts = useMemo(() => {
    if (!examDate) return [];
    const grouped = new Map<
      string,
      {
        subjectId: string;
        title: string;
        previousHeldHours: number;
        previousAttendedHours: number;
        scheduledHours: number;
        loggedHeldHours: number;
        loggedAttendedHours: number;
        plannedBunkHours: number;
        availableHours: number;
        overdueHours: number;
      }
    >();

    for (const session of sessions) {
      if (session.date > examDate) continue;
      let subject = grouped.get(session.subjectId);
      if (!subject) {
        subject = {
          subjectId: session.subjectId,
          title: session.title,
          previousHeldHours: session.previousHeldHours,
          previousAttendedHours: session.previousAttendedHours,
          scheduledHours: 0,
          loggedHeldHours: 0,
          loggedAttendedHours: 0,
          plannedBunkHours: 0,
          availableHours: 0,
          overdueHours: 0,
        };
        grouped.set(session.subjectId, subject);
      }

      if (session.status === 'scheduled') {
        subject.scheduledHours += session.hours;
        if (session.plannedBunk) subject.plannedBunkHours += session.hours;
        if (session.date >= today && !session.plannedBunk) {
          subject.availableHours += session.hours;
        }
        if (session.date < today) subject.overdueHours += session.hours;
      } else {
        subject.loggedHeldHours += session.hours;
        if (session.status === 'attended') {
          subject.loggedAttendedHours += session.hours;
        }
      }
    }

    return [...grouped.values()]
      .map((subject) => {
        const heldHours =
          subject.previousHeldHours +
          subject.loggedHeldHours +
          subject.scheduledHours;
        const attendedHours =
          subject.previousAttendedHours + subject.loggedAttendedHours;
        const hoursToAttend = Math.max(0, 0.75 * heldHours - attendedHours);
        const shortfall = Math.max(0, hoursToAttend - subject.availableHours);
        const projectedAttendance =
          heldHours > 0
            ? ((attendedHours + subject.availableHours) / heldHours) * 100
            : 0;
        return {
          ...subject,
          heldHours,
          hoursToAttend,
          shortfall,
          projectedAttendance,
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [examDate, sessions, today]);

  const chooseExamDate = async (date: string) => {
    setExamDate(date);
    setCalendarTarget(null);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleSingleDateSelect = async (date: string) => {
    if (calendarTarget === 'edit-class') {
      setEditDate(date);
      setCalendarTarget(null);
      setEditError('');
      await Haptics.selectionAsync();
      return;
    }
    await chooseExamDate(date);
  };

  const clearExamDate = () => {
    setExamDate(null);
  };

  const openClassCalendar = () => {
    setFormError('');
    setFormSuccess('');
    setCalendarTarget('classes');
  };

  const submitSession = async () => {
    const title = titleInput.trim();
    const previousHeldHours = Number(
      previousHeldInput.trim().replace(',', '.'),
    );
    const previousAttendedHours = Number(
      previousAttendedInput.trim().replace(',', '.'),
    );
    if (!title) {
      setFormError('Add a subject name.');
      return;
    }
    if (
      !Number.isFinite(previousHeldHours) ||
      previousHeldHours < 0 ||
      !Number.isFinite(previousAttendedHours) ||
      previousAttendedHours < 0
    ) {
      setFormError('Enter valid past hours of 0 or more for this subject.');
      return;
    }
    if (previousAttendedHours > previousHeldHours) {
      setFormError('Past attended hours cannot exceed past held hours.');
      return;
    }
    const dates = [...new Set(selectedClassDates)].sort();
    if (dates.length === 0) {
      setFormError('Select one or more class dates.');
      return;
    }
    if (dates.some((date) => date < today)) {
      setFormError('Choose today or a future date for planned classes.');
      return;
    }
    if (examDate && dates.some((date) => date > examDate)) {
      setFormError('Choose class dates on or before your exam date.');
      return;
    }
    const invalidHoursDate = dates.find((date) => {
      const hours = Number((hoursByDate[date] ?? '').trim().replace(',', '.'));
      return !Number.isFinite(hours) || hours <= 0;
    });
    if (invalidHoursDate) {
      setFormError(`Enter a duration greater than 0 hours for ${displayDate(invalidHoursDate)}.`);
      return;
    }

    addSubjectSessions({
      title,
      previousHeldHours,
      previousAttendedHours,
      classes: dates.map((date) => ({
        date,
        hours: Number((hoursByDate[date] ?? '').trim().replace(',', '.')),
      })),
    });

    setTitleInput('');
    setPreviousHeldInput('0');
    setPreviousAttendedInput('0');
    setSelectedClassDates([]);
    setHoursByDate({});
    setFormError('');
    setFormSuccess(
      `${title} added for ${dates.length} ${dates.length === 1 ? 'date' : 'dates'}. Add another subject below if needed.`,
    );
    setFilter('planned');
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const updateStatus = async (session: ClassSession, status: SessionStatus) => {
    setSessionStatus(session.id, status);
    await Haptics.selectionAsync();
  };

  const updatePlannedBunk = async (session: ClassSession) => {
    setPlannedBunk(session.id, !session.plannedBunk);
    await Haptics.selectionAsync();
  };

  const startEditingSession = (session: ClassSession) => {
    setEditingSessionId(session.id);
    setEditDate(session.date);
    setEditHoursInput(formatHours(session.hours));
    setEditError('');
    setDeleteConfirmationId(null);
  };

  const cancelEditingSession = () => {
    setEditingSessionId(null);
    setEditError('');
  };

  const saveSessionEdit = async (session: ClassSession) => {
    const hours = Number(editHoursInput.trim().replace(',', '.'));
    if (!Number.isFinite(hours) || hours <= 0) {
      setEditError('Enter a duration greater than 0 hours.');
      return;
    }
    if (!editDate) {
      setEditError('Choose a class date.');
      return;
    }

    updateSessionDetails(session.id, editDate, hours);
    setEditingSessionId(null);
    setEditError('');
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const toggleSubject = (subjectId: string) => {
    setExpandedSubjectId((current) =>
      current === subjectId ? null : subjectId,
    );
    setEditingSessionId(null);
    setDeleteConfirmationId(null);
    setEditError('');
  };

  const confirmRemove = (session: ClassSession) => {
    setDeleteConfirmationId(session.id);
    setEditingSessionId(null);
    setEditError('');
  };

  const removeConfirmedSession = async (session: ClassSession) => {
    removeSession(session.id);
    setDeleteConfirmationId(null);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (!isReady) {
    return (
      <View style={[styles.loading, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.loadingLabel}>Loading your planner…</Text>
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
          paddingBottom: Platform.OS === 'web' ? 112 : insets.bottom + 100,
        },
      ]}
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>BUNK PLANNER</Text>
          <Text style={styles.title}>Plan before exam</Text>
        </View>
        <Pressable
          onPress={() => {
            setShowForm((current) => !current);
            setFormError('');
          }}
          style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={showForm ? 'Close subject planner' : 'Plan a subject'}
          testID="toggle-add-class"
        >
          <Feather name={showForm ? 'x' : 'plus'} size={20} color={colors.primaryForeground} />
        </Pressable>
      </View>

      <Text style={styles.intro}>
        Track the hours you plan to bunk and see how much you must attend to stay at 75%.
      </Text>

      {storageError ? (
        <View style={styles.errorBanner}>
          <Feather name="alert-circle" size={16} color={colors.destructive} />
          <Text style={styles.errorText}>{storageError}</Text>
        </View>
      ) : null}

      <View style={styles.examCard}>
        <View style={styles.examCardHeading}>
          <View style={styles.examIcon}>
            <Feather name="flag" size={17} color={colors.primary} />
          </View>
          <View style={styles.examCopy}>
            <Text style={styles.examTitle}>Exam date</Text>
            <Text style={styles.examHint}>
              The forecast includes classes up to this date.
            </Text>
          </View>
          {examDate ? (
            <Text style={styles.examDateBadge}>{displayDate(examDate)}</Text>
          ) : null}
        </View>
        <View style={styles.examDateRow}>
          <Pressable
            onPress={() => setCalendarTarget('exam')}
            style={({ pressed }) => [
              styles.datePickerButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={examDate ? `Change exam date, ${displayDate(examDate)}` : 'Choose exam date'}
            testID="open-exam-date-picker"
          >
            <Feather name="calendar" size={16} color={colors.primary} />
            <Text style={styles.datePickerButtonText} numberOfLines={1}>
              {examDate ? displayDate(examDate) : 'Choose exam date'}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
          </Pressable>
          {examDate ? (
            <Pressable
              onPress={clearExamDate}
              style={({ pressed }) => [
                styles.examDateClearButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Clear exam date"
            >
              <Feather name="x" size={17} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {examDate ? (
        <View
          style={[
            styles.forecastCard,
            bunkPlanShortfall > 0 && forecastSessions.length > 0
              ? styles.forecastCardWarning
              : null,
          ]}
        >
          <View style={styles.forecastHeader}>
            <Text style={styles.forecastEyebrow}>OVERALL ATTENDANCE PLAN</Text>
            <Text style={styles.forecastThrough}>
              Through {displayDate(examDate)}
            </Text>
          </View>
          {forecastSessions.length > 0 ? (
            <>
              <View style={styles.forecastHero}>
                <Text style={styles.forecastValue}>
                  {formatHours(hoursToAttend)}
                </Text>
                <Text style={styles.forecastUnit}>
                  hours to attend before your exam
                </Text>
              </View>
              <View style={styles.forecastStats}>
                <View style={styles.forecastStat}>
                  <Text style={styles.forecastStatValue}>
                    {formatHours(forecastClassHours)}
                  </Text>
                  <Text style={styles.forecastStatLabel}>class hours</Text>
                </View>
                <View style={styles.forecastStat}>
                  <Text style={styles.forecastStatValue}>
                    {formatHours(plannedBunkHours)}
                  </Text>
                  <Text style={styles.forecastStatLabel}>planned bunk</Text>
                </View>
                <View style={styles.forecastStat}>
                  <Text style={styles.forecastStatValue}>
                    {formatHours(hoursAvailableToAttend)}
                  </Text>
                  <Text style={styles.forecastStatLabel}>hours available</Text>
                </View>
              </View>
              {overdueHours > 0 ? (
                <Text style={styles.forecastWarningText}>
                  Log {formatHours(overdueHours)} overdue class hours as attended
                  or bunked. They remain in this forecast until logged.
                  {bunkPlanShortfall > 0
                    ? ` Your current bunk plan also leaves ${formatHours(bunkPlanShortfall)} hours short.`
                    : ''}
                </Text>
              ) : bunkPlanShortfall > 0 ? (
                <Text style={styles.forecastWarningText}>
                  These bunks leave you {formatHours(bunkPlanShortfall)} hours short.
                  Unplan a bunk or add more classes before the exam.
                </Text>
              ) : (
                <Text style={styles.forecastGoodText}>
                  If you attend the remaining non-bunked classes, your projected
                  attendance is {projectedAttendance.toFixed(1)}%.
                </Text>
              )}
            </>
          ) : (
            <Text style={styles.forecastEmptyText}>
              Add each remaining class before {displayDate(examDate)} to see how
              many hours you need to attend.
            </Text>
          )}
          <Text style={styles.forecastNote}>
            Planned bunks affect this forecast; attendance totals update only when
            you log a class as attended or bunked.
          </Text>
        </View>
      ) : (
        <View style={styles.examPrompt}>
          <Feather name="info" size={16} color={colors.primary} />
          <Text style={styles.examPromptText}>
            Set your exam date, then add each remaining class to build a bunk plan.
          </Text>
        </View>
      )}

      {examDate && subjectForecasts.length > 0 ? (
        <View style={styles.subjectForecastSection}>
          <View style={styles.subjectForecastSectionHeader}>
            <Text style={styles.forecastEyebrow}>SUBJECT FORECASTS</Text>
            <Text style={styles.subjectForecastSectionNote}>
              Past subject hours stay separate from overall totals.
            </Text>
          </View>
          {subjectForecasts.map((subject) => (
            <View
              key={subject.subjectId}
              style={[
                styles.subjectForecastCard,
                subject.shortfall > 0 && styles.subjectForecastCardWarning,
              ]}
            >
              <View style={styles.subjectForecastTop}>
                <Text style={styles.subjectForecastTitle} numberOfLines={1}>
                  {subject.title}
                </Text>
                <Text style={styles.subjectForecastHours}>
                  {formatHours(subject.hoursToAttend)}h
                </Text>
              </View>
              <Text style={styles.subjectForecastSubtitle}>
                to attend for this subject to stay at 75%
              </Text>
              <Text style={styles.subjectForecastDetail}>
                Past: {formatHours(subject.previousHeldHours)}h held ·{' '}
                {formatHours(subject.previousAttendedHours)}h attended
              </Text>
              <Text style={styles.subjectForecastDetail}>
                Before exam: {formatHours(subject.scheduledHours)}h scheduled ·{' '}
                {formatHours(subject.plannedBunkHours)}h planned bunk ·{' '}
                {formatHours(subject.availableHours)}h available to attend
              </Text>
              {subject.overdueHours > 0 ? (
                <Text style={styles.forecastWarningText}>
                  Log {formatHours(subject.overdueHours)} overdue class hours as
                  attended or bunked.
                  {subject.shortfall > 0
                    ? ` This plan also leaves ${formatHours(subject.shortfall)} hours short.`
                    : ''}
                </Text>
              ) : subject.shortfall > 0 ? (
                <Text style={styles.forecastWarningText}>
                  This subject’s plan leaves {formatHours(subject.shortfall)} hours
                  short. Unplan a bunk or add more classes.
                </Text>
              ) : (
                <Text style={styles.forecastGoodText}>
                  Attending the available classes projects {subject.projectedAttendance.toFixed(1)}%.
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.summaryCard}>
        <View style={styles.summaryIcon}>
          <Feather name="calendar" size={18} color={colors.primary} />
        </View>
        <View style={styles.summaryCopy}>
          <Text style={styles.summaryTitle}>
            {sessions.filter((session) => session.status === 'scheduled').length}{' '}
            {sessions.filter((session) => session.status === 'scheduled').length === 1
              ? 'class planned'
              : 'classes planned'}
          </Text>
          <Text style={styles.summarySubtitle}>
            {formatHours(plannedHours)} hours not yet counted
          </Text>
        </View>
        <View style={styles.summaryAccent} />
      </View>

      {showForm ? (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Text style={styles.formTitle}>Plan a subject</Text>
            <Text style={styles.formHint}>
              Select several class dates, then set the hours for each one.
            </Text>
          </View>
          {formSuccess ? (
            <Text style={styles.formSuccess}>{formSuccess}</Text>
          ) : null}
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>SUBJECT</Text>
            <TextInput
              value={titleInput}
              onChangeText={(value) => {
                setTitleInput(value);
                setFormSuccess('');
              }}
              placeholder="e.g. Biology"
              placeholderTextColor={colors.mutedForeground}
              style={styles.input}
              returnKeyType="next"
              accessibilityLabel="Subject name"
              testID="subject-name-input"
            />
          </View>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>PAST HOURS FOR THIS SUBJECT</Text>
            <Text style={styles.historyNote}>
              Cumulative hours so far. These affect this subject’s forecast only,
              not your overall attendance totals.
            </Text>
            <View style={styles.historyHoursRow}>
              <View style={styles.historyHourField}>
                <Text style={styles.historyHourLabel}>Held</Text>
                <TextInput
                  value={previousHeldInput}
                  onChangeText={(value) => {
                    setPreviousHeldInput(value);
                    setFormError('');
                    setFormSuccess('');
                  }}
                  placeholder="0"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.historyHoursInput}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Past hours held for this subject"
                  testID="subject-past-held-hours"
                />
              </View>
              <View style={styles.historyHourField}>
                <Text style={styles.historyHourLabel}>Attended</Text>
                <TextInput
                  value={previousAttendedInput}
                  onChangeText={(value) => {
                    setPreviousAttendedInput(value);
                    setFormError('');
                    setFormSuccess('');
                  }}
                  placeholder="0"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.historyHoursInput}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Past hours attended for this subject"
                  testID="subject-past-attended-hours"
                />
              </View>
            </View>
          </View>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>CLASS DATES</Text>
            <Pressable
              onPress={openClassCalendar}
              style={({ pressed }) => [
                styles.datePickerButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Select class dates. ${selectedClassDates.length} selected.`}
              testID="open-class-date-picker"
            >
              <Feather name="calendar" size={16} color={colors.primary} />
              <Text style={styles.datePickerButtonText}>
                {selectedClassDates.length > 0
                  ? `${selectedClassDates.length} ${selectedClassDates.length === 1 ? 'date' : 'dates'} selected`
                  : 'Select one or more dates'}
              </Text>
              <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
            </Pressable>
          </View>
          {selectedClassDates.length > 0 ? (
            <View style={styles.classDatesList}>
              {[...selectedClassDates].sort().map((date) => (
                <View key={date} style={styles.classDateRow}>
                  <View style={styles.classDateCopy}>
                    <Text style={styles.classDateTitle}>{displayDate(date)}</Text>
                      <Text style={styles.classDateCaption}>±0.5h or enter manually</Text>
                  </View>
                  <HoursStepper
                    value={hoursByDate[date] ?? '1'}
                    onChangeText={(value) => {
                      setHoursByDate((current) => ({ ...current, [date]: value }));
                      setFormError('');
                      setFormSuccess('');
                    }}
                    accessibilityLabel={`Class hours for ${displayDate(date)}`}
                    testID={`class-hours-${date}`}
                    unit="h"
                    styles={styles}
                    colors={colors}
                  />
                  <Pressable
                    onPress={() => {
                      setSelectedClassDates((current) =>
                        current.filter((item) => item !== date),
                      );
                      setHoursByDate((current) => {
                        const next = { ...current };
                        delete next[date];
                        return next;
                      });
                    }}
                    style={({ pressed }) => [
                      styles.removeDateButton,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${displayDate(date)} from selected dates`}
                  >
                    <Feather name="x" size={16} color={colors.mutedForeground} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          {formError ? <Text style={styles.formError}>{formError}</Text> : null}
          <Pressable
            onPress={submitSession}
            style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
            accessibilityRole="button"
            testID="save-class"
          >
            <Feather name="plus" size={17} color={colors.primaryForeground} />
            <Text style={styles.saveText}>Add subject to planner</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.filterRow}>
        <Pressable
          onPress={() => setFilter('planned')}
          style={[styles.filterButton, filter === 'planned' && styles.filterActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'planned' }}
        >
          <Text style={[styles.filterText, filter === 'planned' && styles.filterTextActive]}>
            Upcoming
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setFilter('logged')}
          style={[styles.filterButton, filter === 'logged' && styles.filterActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'logged' }}
        >
          <Text style={[styles.filterText, filter === 'logged' && styles.filterTextActive]}>
            Logged
          </Text>
        </Pressable>
      </View>

      {subjectGroups.length > 0 ? (
        <View style={styles.sessionList}>
          {subjectGroups.map((group) => {
            const expanded = expandedSubjectId === group.subjectId;
            const groupHours = group.sessions.reduce(
              (total, session) => total + session.hours,
              0,
            );
            const plannedBunkCount = group.sessions.filter(
              (session) => session.status === 'scheduled' && session.plannedBunk,
            ).length;
            return (
              <View key={group.subjectId} style={styles.subjectGroupCard}>
                <Pressable
                  onPress={() => toggleSubject(group.subjectId)}
                  style={({ pressed }) => [
                    styles.subjectGroupHeader,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${group.title}, ${group.sessions.length} ${filter === 'planned' ? 'planned' : 'logged'} ${group.sessions.length === 1 ? 'class' : 'classes'}. ${expanded ? 'Hide' : 'Show'} class details.`}
                  testID={`subject-group-${group.subjectId}`}
                >
                  <View style={styles.subjectGroupIcon}>
                    <Feather
                      name={filter === 'planned' ? 'book-open' : 'book'}
                      size={17}
                      color={colors.primary}
                    />
                  </View>
                  <View style={styles.subjectGroupCopy}>
                    <Text style={styles.subjectGroupTitle} numberOfLines={1}>
                      {group.title}
                    </Text>
                    <Text style={styles.subjectGroupSummary}>
                      {group.sessions.length}{' '}
                      {filter === 'planned' ? 'planned' : 'logged'}{' '}
                      {group.sessions.length === 1 ? 'class' : 'classes'} ·{' '}
                      {formatHours(groupHours)}h total
                    </Text>
                    {plannedBunkCount > 0 ? (
                      <Text style={styles.subjectGroupBunkSummary}>
                        {plannedBunkCount}{' '}
                        {plannedBunkCount === 1 ? 'planned bunk' : 'planned bunks'}
                      </Text>
                    ) : null}
                    <Text style={styles.subjectGroupDetailHint}>
                      {expanded
                        ? 'Tap to hide class details'
                        : 'Tap to view and edit classes'}
                    </Text>
                  </View>
                  <Feather
                    name={expanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.mutedForeground}
                  />
                </Pressable>
                {expanded ? (
                  <View style={styles.subjectGroupSessions}>
                    {group.sessions.map((session) => (
                      <SessionCard
                        key={session.id}
                        session={session}
                        onStatus={updateStatus}
                        onPlanBunk={updatePlannedBunk}
                        onRemove={confirmRemove}
                        onEdit={startEditingSession}
                        isEditing={editingSessionId === session.id}
                        editDate={editDate}
                        editHours={editHoursInput}
                        editError={editError}
                        onOpenEditDate={() => {
                          setCalendarTarget('edit-class');
                          setEditError('');
                        }}
                        onEditHours={(value) => {
                          setEditHoursInput(value);
                          setEditError('');
                        }}
                        onSaveEdit={saveSessionEdit}
                        onCancelEdit={cancelEditingSession}
                        confirmDelete={deleteConfirmationId === session.id}
                        onConfirmDelete={removeConfirmedSession}
                        onCancelDelete={() => setDeleteConfirmationId(null)}
                        examDate={examDate}
                        styles={styles}
                        colors={colors}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Feather name={filter === 'planned' ? 'calendar' : 'check-circle'} size={22} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>
            {filter === 'planned' ? 'Nothing planned yet' : 'No classes logged'}
          </Text>
          <Text style={styles.emptyText}>
            {filter === 'planned'
              ? 'Choose a subject, select its class dates, and enter hours for each date.'
              : 'Log a planned class as attended or bunked to see it here.'}
          </Text>
          {filter === 'planned' && !showForm ? (
            <Pressable
              onPress={() => setShowForm(true)}
              style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.emptyActionText}>Plan a subject</Text>
              <Feather name="arrow-right" size={15} color={colors.primary} />
            </Pressable>
          ) : null}
        </View>
      )}
      <CalendarModal
        visible={calendarTarget !== null}
        mode={calendarTarget === 'classes' ? 'multiple' : 'single'}
        initialDate={
          calendarTarget === 'classes'
            ? selectedClassDates[0] ?? examDate ?? today
            : calendarTarget === 'edit-class'
              ? editDate || editingSession?.date || today
              : examDate ?? today
        }
        selectedDate={calendarTarget === 'edit-class' ? editDate : examDate}
        selectedDates={selectedClassDates}
        minDate={
          calendarTarget === 'edit-class' &&
          editingSession?.status !== 'scheduled'
            ? '1970-01-01'
            : today
        }
        maxDate={calendarTarget === 'classes' ? examDate : null}
        onClose={() => setCalendarTarget(null)}
        onSelectDate={handleSingleDateSelect}
        onApplyDates={(dates) => {
          setSelectedClassDates(dates);
          setHoursByDate((current) => {
            const next: Record<string, string> = {};
            for (const date of dates) next[date] = current[date] ?? '1';
            return next;
          });
          setCalendarTarget(null);
          setFormError('');
          setFormSuccess('');
        }}
        singleTitle={
          calendarTarget === 'edit-class' ? 'Change class date' : undefined
        }
        singleHint={
          calendarTarget === 'edit-class'
            ? 'Choose the correct date for this class.'
            : undefined
        }
        colors={colors}
        styles={styles}
      />
    </KeyboardAwareScrollViewCompat>
  );
}

function HoursStepper({
  value,
  onChangeText,
  accessibilityLabel,
  testID,
  unit,
  styles,
  colors,
}: {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
  testID: string;
  unit: string;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useColors>;
}) {
  const parsedValue = Number(value.trim().replace(',', '.'));
  const currentValue = Math.max(
    0,
    Number.isFinite(parsedValue) ? parsedValue : 0,
  );
  const adjustHours = (change: number) => {
    const nextValue = Math.max(
      0,
      Math.round((currentValue + change) * 100) / 100,
    );
    onChangeText(formatHours(nextValue));
  };

  return (
    <View style={styles.hoursStepper}>
      <Pressable
        onPress={() => adjustHours(-0.5)}
        disabled={currentValue <= 0}
        style={({ pressed }) => [
          styles.hoursStepperButton,
          currentValue <= 0 && styles.hoursStepperButtonDisabled,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${accessibilityLabel.toLowerCase()} by half an hour`}
        accessibilityState={{ disabled: currentValue <= 0 }}
        testID={`${testID}-minus`}
      >
        <Feather name="minus" size={15} color={colors.primary} />
      </Pressable>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="1"
        placeholderTextColor={colors.mutedForeground}
        style={styles.hoursStepperInput}
        keyboardType="decimal-pad"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      />
      <Pressable
        onPress={() => adjustHours(0.5)}
        style={({ pressed }) => [
          styles.hoursStepperButton,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${accessibilityLabel.toLowerCase()} by half an hour`}
        testID={`${testID}-plus`}
      >
        <Feather name="plus" size={15} color={colors.primary} />
      </Pressable>
      <Text style={styles.hoursStepperUnit}>{unit}</Text>
    </View>
  );
}

function SessionCard({
  session,
  onStatus,
  onPlanBunk,
  onRemove,
  onEdit,
  isEditing,
  editDate,
  editHours,
  editError,
  onOpenEditDate,
  onEditHours,
  onSaveEdit,
  onCancelEdit,
  confirmDelete,
  onConfirmDelete,
  onCancelDelete,
  examDate,
  styles,
  colors,
}: {
  session: ClassSession;
  onStatus: (session: ClassSession, status: SessionStatus) => void;
  onPlanBunk: (session: ClassSession) => void;
  onRemove: (session: ClassSession) => void;
  onEdit: (session: ClassSession) => void;
  isEditing: boolean;
  editDate: string;
  editHours: string;
  editError: string;
  onOpenEditDate: () => void;
  onEditHours: (hours: string) => void;
  onSaveEdit: (session: ClassSession) => void;
  onCancelEdit: () => void;
  confirmDelete: boolean;
  onConfirmDelete: (session: ClassSession) => void;
  onCancelDelete: () => void;
  examDate: string | null;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useColors>;
}) {
  const recorded = session.status !== 'scheduled';
  const afterExam = Boolean(examDate && session.date > examDate);
  const overdue =
    !recorded && session.date < localDateKey(new Date());
  const canTogglePlannedBunk =
    !recorded &&
    (session.plannedBunk ||
      (session.date >= localDateKey(new Date()) && !afterExam));
  return (
    <View style={styles.sessionCard}>
      <View style={styles.sessionTop}>
        <View style={styles.dateBadge}>
          <Text style={styles.dateDay}>{session.date.slice(8, 10)}</Text>
          <Text style={styles.dateMonth}>
            {new Date(
              Number(session.date.slice(0, 4)),
              Number(session.date.slice(5, 7)) - 1,
              Number(session.date.slice(8, 10)),
            ).toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}
          </Text>
        </View>
        <View style={styles.sessionDetails}>
          <View style={styles.sessionTitleLine}>
            <Text style={styles.sessionTitle} numberOfLines={1}>
              {session.title}
            </Text>
            <View style={styles.sessionHeaderActions}>
              <Pressable
                onPress={() => onEdit(session)}
                style={({ pressed }) => [
                  styles.sessionHeaderButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${session.title} on ${displayDate(session.date)}`}
                testID={`edit-session-${session.id}`}
              >
                <Feather name="edit-2" size={15} color={colors.primary} />
              </Pressable>
              <Pressable
                onPress={() => onRemove(session)}
                style={({ pressed }) => [
                  styles.sessionHeaderButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${session.title} on ${displayDate(session.date)}`}
                testID={`remove-session-${session.id}`}
              >
                <Feather name="trash-2" size={15} color={colors.destructive} />
              </Pressable>
            </View>
          </View>
          <Text style={styles.sessionMeta}>
            {displayDate(session.date)} · {formatHours(session.hours)} {session.hours === 1 ? 'hour' : 'hours'}
          </Text>
          {session.plannedBunk && !recorded ? (
            <View style={styles.plannedBunkTag}>
              <Feather name="check-circle" size={12} color={colors.accentForeground} />
              <Text style={styles.plannedBunkTagText}>Planned bunk</Text>
            </View>
          ) : null}
          {afterExam ? (
            <Text style={styles.afterExamText}>After exam · not in forecast</Text>
          ) : null}
          {overdue ? (
            <Text style={styles.overdueText}>
              Past class · log as attended or bunked
            </Text>
          ) : null}
          {recorded ? (
            <View style={styles.loggedLine}>
              <Feather
                name={session.status === 'attended' ? 'check-circle' : 'x-circle'}
                size={13}
                color={session.status === 'attended' ? colors.primary : colors.destructive}
              />
              <Text
                style={[
                  styles.loggedText,
                  session.status === 'attended' ? styles.attendedText : styles.missedText,
                ]}
              >
                {session.status === 'attended' ? 'Attended' : 'Bunked'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {isEditing ? (
        <View style={styles.editSessionPanel}>
          <Text style={styles.editSessionLabel}>CLASS DATE</Text>
          <Pressable
            onPress={onOpenEditDate}
            style={({ pressed }) => [
              styles.editDateButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Change class date, currently ${displayDate(editDate)}`}
            testID={`edit-session-date-${session.id}`}
          >
            <Feather name="calendar" size={15} color={colors.primary} />
            <Text style={styles.editDateText}>{displayDate(editDate)}</Text>
            <Feather name="chevron-down" size={15} color={colors.mutedForeground} />
          </Pressable>
          <Text style={styles.editSessionLabel}>CLASS HOURS</Text>
          <View style={styles.editHoursRow}>
            <HoursStepper
              value={editHours}
              onChangeText={onEditHours}
              accessibilityLabel={`Class hours for ${session.title}`}
              testID={`edit-session-hours-${session.id}`}
              unit="h"
              styles={styles}
              colors={colors}
            />
          </View>
          {editError ? <Text style={styles.formError}>{editError}</Text> : null}
          <View style={styles.editSessionActions}>
            <Pressable
              onPress={onCancelEdit}
              style={({ pressed }) => [
                styles.editCancelButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Cancel class edit"
            >
              <Text style={styles.editCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onSaveEdit(session)}
              style={({ pressed }) => [
                styles.editSaveButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Save class changes"
              testID={`save-session-edit-${session.id}`}
            >
              <Feather name="check" size={15} color={colors.primaryForeground} />
              <Text style={styles.editSaveText}>Save changes</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          {recorded ? (
            <Pressable
              onPress={() => onStatus(session, 'scheduled')}
              style={({ pressed }) => [styles.undoButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Undo attendance result for ${session.title}`}
            >
              <Feather name="rotate-ccw" size={14} color={colors.mutedForeground} />
              <Text style={styles.undoText}>Undo log</Text>
            </Pressable>
          ) : (
            <View style={styles.sessionActions}>
              <Pressable
                onPress={() => onStatus(session, 'attended')}
                style={({ pressed }) => [styles.attendedButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${session.title} attended`}
                testID={`mark-attended-${session.id}`}
              >
                <Feather name="check" size={15} color={colors.primary} />
                <Text style={styles.attendedButtonText}>Attended</Text>
              </Pressable>
              <Pressable
                onPress={() => onStatus(session, 'missed')}
                style={({ pressed }) => [styles.missedButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${session.title} bunked`}
              >
                <Feather name="x" size={15} color={colors.accentForeground} />
                <Text style={styles.missedButtonText}>Bunked</Text>
              </Pressable>
            </View>
          )}
          {canTogglePlannedBunk ? (
            <Pressable
              onPress={() => onPlanBunk(session)}
              style={({ pressed }) => [
                styles.planBunkButton,
                session.plannedBunk && styles.planBunkButtonActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: session.plannedBunk }}
              accessibilityLabel={
                session.plannedBunk
                  ? `Remove planned bunk for ${session.title}`
                  : `Plan to bunk ${session.title}`
              }
            >
              <Feather
                name={session.plannedBunk ? 'check-square' : 'square'}
                size={15}
                color={session.plannedBunk ? colors.accentForeground : colors.mutedForeground}
              />
              <Text
                style={[
                  styles.planBunkText,
                  session.plannedBunk && styles.planBunkTextActive,
                ]}
              >
                {session.plannedBunk ? 'Planned bunk' : 'Plan to bunk'}
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
      {confirmDelete ? (
        <View style={styles.deleteConfirmPanel}>
          <Text style={styles.deleteConfirmTitle}>Remove this class?</Text>
          <Text style={styles.deleteConfirmMessage}>
            {recorded
              ? 'Its hours will also be removed from your overall attendance totals.'
              : 'This planned class will be removed from your subject plan.'}
          </Text>
          <View style={styles.deleteConfirmActions}>
            <Pressable
              onPress={onCancelDelete}
              style={({ pressed }) => [
                styles.deleteCancelButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Keep class"
            >
              <Text style={styles.deleteCancelText}>Keep class</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirmDelete(session)}
              style={({ pressed }) => [
                styles.deleteConfirmButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Confirm removal of ${session.title}`}
              testID={`confirm-remove-session-${session.id}`}
            >
              <Feather name="trash-2" size={14} color={colors.primaryForeground} />
              <Text style={styles.deleteConfirmButtonText}>Remove class</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function CalendarModal({
  visible,
  mode,
  initialDate,
  selectedDate,
  selectedDates,
  minDate,
  maxDate,
  onClose,
  onSelectDate,
  onApplyDates,
  singleTitle,
  singleHint,
  colors,
  styles,
}: {
  visible: boolean;
  mode: 'single' | 'multiple';
  initialDate: string;
  selectedDate: string | null;
  selectedDates: string[];
  minDate: string;
  maxDate: string | null;
  onClose: () => void;
  onSelectDate: (date: string) => void;
  onApplyDates: (dates: string[]) => void;
  singleTitle?: string;
  singleHint?: string;
  colors: ReturnType<typeof useColors>;
  styles: ReturnType<typeof createStyles>;
}) {
  const [visibleMonth, setVisibleMonth] = useState(() => parseDateKey(initialDate));
  const [draftDates, setDraftDates] = useState<string[]>(selectedDates);

  useEffect(() => {
    if (!visible) return;
    setVisibleMonth(parseDateKey(initialDate));
    setDraftDates(selectedDates);
  }, [visible, initialDate, selectedDates]);

  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const monthIndex = year * 12 + month;
  const minMonth = parseDateKey(minDate);
  const minMonthIndex = minMonth.getFullYear() * 12 + minMonth.getMonth();
  const maxMonth = maxDate ? parseDateKey(maxDate) : null;
  const maxMonthIndex = maxMonth
    ? maxMonth.getFullYear() * 12 + maxMonth.getMonth()
    : null;
  const canGoPrevious = monthIndex > minMonthIndex;
  const canGoNext = maxMonthIndex === null || monthIndex < maxMonthIndex;
  const leadingBlankDays = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.ceil((leadingBlankDays + daysInMonth) / 7) * 7;
  const calendarCells = Array.from({ length: cellCount }, (_, index) => {
    const day = index - leadingBlankDays + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });

  const moveMonth = (offset: number) => {
    setVisibleMonth((current) =>
      new Date(current.getFullYear(), current.getMonth() + offset, 1),
    );
  };

  const toggleDate = (date: string) => {
    setDraftDates((current) =>
      current.includes(date)
        ? current.filter((item) => item !== date)
        : [...current, date].sort(),
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.calendarOverlay}>
        <Pressable
          style={styles.calendarBackdrop}
          onPress={onClose}
          accessibilityLabel="Close calendar"
        />
        <View style={styles.calendarCard}>
          <View style={styles.calendarHeader}>
            <View style={styles.calendarHeaderCopy}>
              <Text style={styles.calendarTitle}>
                {mode === 'single'
                  ? singleTitle ?? 'Choose exam date'
                  : 'Select class dates'}
              </Text>
              <Text style={styles.calendarHint}>
                {mode === 'single'
                  ? singleHint ?? 'Tap a date to set your exam.'
                  : 'Tap every date this subject has a class.'}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.calendarCloseButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Close calendar"
            >
              <Feather name="x" size={19} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <View style={styles.calendarMonthRow}>
            <Pressable
              onPress={() => moveMonth(-1)}
              disabled={!canGoPrevious}
              style={({ pressed }) => [
                styles.calendarNavButton,
                !canGoPrevious && styles.calendarNavDisabled,
                pressed && canGoPrevious && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              accessibilityState={{ disabled: !canGoPrevious }}
            >
              <Feather
                name="chevron-left"
                size={18}
                color={canGoPrevious ? colors.foreground : colors.mutedForeground}
              />
            </Pressable>
            <Text style={styles.calendarMonthTitle}>
              {visibleMonth.toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
              })}
            </Text>
            <Pressable
              onPress={() => moveMonth(1)}
              disabled={!canGoNext}
              style={({ pressed }) => [
                styles.calendarNavButton,
                !canGoNext && styles.calendarNavDisabled,
                pressed && canGoNext && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{ disabled: !canGoNext }}
            >
              <Feather
                name="chevron-right"
                size={18}
                color={canGoNext ? colors.foreground : colors.mutedForeground}
              />
            </Pressable>
          </View>

          <View style={styles.calendarWeekHeader}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((weekday) => (
              <Text key={weekday} style={styles.calendarWeekday}>
                {weekday}
              </Text>
            ))}
          </View>
          <View style={styles.calendarGrid}>
            {calendarCells.map((day, index) => {
              if (day === null) {
                return <View key={`blank-${index}`} style={styles.calendarDaySlot} />;
              }
              const date = localDateKey(new Date(year, month, day));
              const isSelected =
                mode === 'single'
                  ? selectedDate === date
                  : draftDates.includes(date);
              const outsideRange = date < minDate || Boolean(maxDate && date > maxDate);
              const disabled =
                outsideRange &&
                !(mode === 'multiple' && isSelected);
              const spokenDate = parseDateKey(date).toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              });

              return (
                <Pressable
                  key={date}
                  onPress={() => {
                    if (mode === 'single') onSelectDate(date);
                    else toggleDate(date);
                  }}
                  disabled={disabled}
                  style={({ pressed }) => [
                    styles.calendarDaySlot,
                    styles.calendarDayButton,
                    isSelected && styles.calendarDaySelected,
                    disabled && styles.calendarDayDisabled,
                    pressed && !disabled && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={spokenDate}
                  accessibilityState={{ selected: isSelected, disabled }}
                >
                  <Text
                    style={[
                      styles.calendarDayText,
                      isSelected && styles.calendarDayTextSelected,
                      disabled && styles.calendarDayTextDisabled,
                    ]}
                  >
                    {day}
                  </Text>
                  {mode === 'multiple' && isSelected ? (
                    <View style={styles.calendarSelectedDot} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {mode === 'multiple' ? (
            <View style={styles.calendarFooter}>
              <Text style={styles.calendarSelectionText}>
                {draftDates.length} {draftDates.length === 1 ? 'date' : 'dates'} selected
              </Text>
              <View style={styles.calendarFooterActions}>
                <Pressable
                  onPress={onClose}
                  style={({ pressed }) => [
                    styles.calendarCancelButton,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={styles.calendarCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => onApplyDates([...draftDates].sort())}
                  disabled={draftDates.length === 0}
                  style={({ pressed }) => [
                    styles.calendarApplyButton,
                    draftDates.length === 0 && styles.calendarApplyDisabled,
                    pressed && draftDates.length > 0 && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: draftDates.length === 0 }}
                >
                  <Text style={styles.calendarApplyText}>Use dates</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.calendarSingleFooter}>
              <Feather name="info" size={14} color={colors.mutedForeground} />
              <Text style={styles.calendarSelectionText}>
                {selectedDate ? `Current date: ${displayDate(selectedDate)}` : 'Choose a date'}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 20, gap: 15 },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      gap: 12,
    },
    loadingLabel: { color: colors.mutedForeground, fontSize: 14 },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      marginBottom: 1,
    },
    eyebrow: {
      fontSize: 11,
      letterSpacing: 1.4,
      fontFamily: 'Inter_600SemiBold',
      color: colors.mutedForeground,
      marginBottom: 5,
    },
    title: {
      fontSize: 29,
      lineHeight: 35,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
      letterSpacing: -0.8,
    },
    addButton: {
      width: 43,
      height: 43,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      marginBottom: 1,
    },
    intro: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.mutedForeground,
      fontFamily: 'Inter_400Regular',
      maxWidth: 330,
      marginTop: -8,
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
    errorText: { color: colors.accentForeground, fontSize: 12, flex: 1 },
    examCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 19,
      padding: 14,
      gap: 11,
    },
    examCardHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    examIcon: {
      width: 35,
      height: 35,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    examCopy: { flex: 1, minWidth: 0, gap: 2 },
    examTitle: {
      color: colors.foreground,
      fontSize: 13,
      fontFamily: 'Inter_700Bold',
    },
    examHint: {
      color: colors.mutedForeground,
      fontSize: 10,
      lineHeight: 14,
      fontFamily: 'Inter_400Regular',
    },
    examDateBadge: {
      color: colors.primary,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    examDateRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    datePickerButton: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 12,
      backgroundColor: colors.background,
      paddingHorizontal: 12,
    },
    datePickerButtonText: {
      flex: 1,
      minWidth: 0,
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
    },
    examDateClearButton: {
      width: 38,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.muted,
    },
    examPrompt: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: colors.secondary,
      borderRadius: 15,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    examPromptText: {
      flex: 1,
      color: colors.secondaryForeground,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_500Medium',
    },
    forecastCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 20,
      padding: 15,
      gap: 11,
    },
    forecastCardWarning: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    forecastHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    forecastEyebrow: {
      color: colors.mutedForeground,
      fontSize: 9,
      letterSpacing: 1,
      fontFamily: 'Inter_600SemiBold',
    },
    forecastThrough: {
      color: colors.secondaryForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    forecastHero: { gap: 1 },
    forecastValue: {
      color: colors.primary,
      fontSize: 37,
      lineHeight: 43,
      letterSpacing: -1,
      fontFamily: 'Inter_700Bold',
    },
    forecastUnit: {
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    forecastStats: {
      flexDirection: 'row',
      gap: 7,
      marginTop: 1,
    },
    forecastStat: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
      borderRadius: 12,
      paddingHorizontal: 5,
      paddingVertical: 9,
    },
    forecastStatValue: {
      color: colors.primary,
      fontSize: 13,
      fontFamily: 'Inter_700Bold',
    },
    forecastStatLabel: {
      color: colors.secondaryForeground,
      fontSize: 8,
      marginTop: 2,
      textAlign: 'center',
      fontFamily: 'Inter_500Medium',
    },
    forecastGoodText: {
      color: colors.primary,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_500Medium',
    },
    forecastWarningText: {
      color: colors.accentForeground,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_600SemiBold',
    },
    forecastEmptyText: {
      color: colors.mutedForeground,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_400Regular',
    },
    forecastNote: {
      color: colors.mutedForeground,
      fontSize: 9,
      lineHeight: 13,
      fontFamily: 'Inter_400Regular',
    },
    subjectForecastSection: { gap: 10 },
    subjectForecastSectionHeader: { gap: 3 },
    subjectForecastSectionNote: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: 'Inter_400Regular',
    },
    subjectForecastCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 17,
      padding: 13,
      gap: 5,
    },
    subjectForecastCardWarning: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    subjectForecastTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    subjectForecastTitle: {
      flex: 1,
      color: colors.foreground,
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
    },
    subjectForecastHours: {
      color: colors.primary,
      fontSize: 20,
      fontFamily: 'Inter_700Bold',
    },
    subjectForecastSubtitle: {
      color: colors.secondaryForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    subjectForecastDetail: {
      color: colors.mutedForeground,
      fontSize: 9,
      lineHeight: 13,
      fontFamily: 'Inter_400Regular',
    },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.secondary,
      borderRadius: 18,
      paddingHorizontal: 15,
      paddingVertical: 15,
      overflow: 'hidden',
      gap: 12,
    },
    summaryIcon: {
      width: 38,
      height: 38,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
    },
    summaryCopy: { flex: 1 },
    summaryTitle: {
      fontSize: 14,
      color: colors.secondaryForeground,
      fontFamily: 'Inter_700Bold',
    },
    summarySubtitle: {
      fontSize: 11,
      color: colors.mutedForeground,
      marginTop: 3,
      fontFamily: 'Inter_400Regular',
    },
    summaryAccent: {
      width: 7,
      alignSelf: 'stretch',
      borderRadius: 4,
      backgroundColor: colors.primary,
      opacity: 0.75,
    },
    formCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      borderRadius: 20,
      gap: 13,
    },
    formHeader: { gap: 4, marginBottom: 1 },
    formTitle: {
      fontSize: 16,
      color: colors.foreground,
      fontFamily: 'Inter_700Bold',
    },
    formHint: {
      fontSize: 11,
      color: colors.mutedForeground,
      fontFamily: 'Inter_400Regular',
    },
    historyNote: {
      color: colors.mutedForeground,
      fontSize: 9,
      lineHeight: 13,
      fontFamily: 'Inter_400Regular',
    },
    historyHoursRow: { flexDirection: 'row', gap: 10 },
    historyHourField: { flex: 1, gap: 5 },
    historyHourLabel: {
      color: colors.secondaryForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    historyHoursInput: {
      minHeight: 42,
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 11,
      backgroundColor: colors.background,
      paddingHorizontal: 11,
      color: colors.foreground,
      fontSize: 13,
      fontFamily: 'Inter_500Medium',
    },
    formSuccess: {
      color: colors.primary,
      backgroundColor: colors.secondary,
      borderRadius: 11,
      paddingHorizontal: 11,
      paddingVertical: 9,
      fontSize: 11,
      lineHeight: 16,
      fontFamily: 'Inter_500Medium',
    },
    inputField: { gap: 6 },
    inputLabel: {
      color: colors.mutedForeground,
      fontSize: 10,
      letterSpacing: 0.8,
      fontFamily: 'Inter_600SemiBold',
    },
    input: {
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 12,
      backgroundColor: colors.background,
      paddingHorizontal: 11,
      paddingVertical: 11,
      color: colors.foreground,
      fontSize: 13,
      fontFamily: 'Inter_500Medium',
    },
    classDatesList: { gap: 8 },
    classDateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 9,
      paddingVertical: 8,
      backgroundColor: colors.secondary,
      borderRadius: 13,
    },
    classDateCopy: { flex: 1, minWidth: 0, gap: 2 },
    classDateTitle: {
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    classDateCaption: {
      color: colors.mutedForeground,
      fontSize: 9,
      fontFamily: 'Inter_400Regular',
    },
    hoursStepper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    hoursStepperButton: {
      width: 30,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hoursStepperButtonDisabled: { opacity: 0.38 },
    hoursStepperInput: {
      width: 52,
      height: 40,
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 10,
      backgroundColor: colors.card,
      paddingHorizontal: 3,
      color: colors.foreground,
      fontSize: 12,
      textAlign: 'center',
      fontFamily: 'Inter_600SemiBold',
    },
    hoursStepperUnit: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
    },
    removeDateButton: {
      width: 30,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    formError: { color: colors.destructive, fontSize: 12, lineHeight: 17 },
    saveButton: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      paddingVertical: 13,
      borderRadius: 13,
      marginTop: 1,
    },
    saveText: {
      color: colors.primaryForeground,
      fontSize: 13,
      fontFamily: 'Inter_600SemiBold',
    },
    filterRow: {
      flexDirection: 'row',
      padding: 4,
      borderRadius: 14,
      backgroundColor: colors.muted,
      alignSelf: 'flex-start',
    },
    filterButton: {
      minWidth: 91,
      alignItems: 'center',
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 11,
    },
    filterActive: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      elevation: 1,
    },
    filterText: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
    },
    filterTextActive: {
      color: colors.foreground,
      fontFamily: 'Inter_600SemiBold',
    },
    sessionList: { gap: 10 },
    subjectGroupCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      overflow: 'hidden',
    },
    subjectGroupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
    },
    subjectGroupIcon: {
      width: 39,
      height: 39,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    subjectGroupCopy: { flex: 1, minWidth: 0, gap: 3 },
    subjectGroupTitle: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
    },
    subjectGroupSummary: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: 'Inter_500Medium',
    },
    subjectGroupBunkSummary: {
      color: colors.accentForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    subjectGroupDetailHint: {
      color: colors.primary,
      fontSize: 9,
      fontFamily: 'Inter_600SemiBold',
    },
    subjectGroupSessions: {
      gap: 9,
      padding: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    sessionCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 13,
      gap: 12,
    },
    sessionTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    dateBadge: {
      width: 47,
      height: 51,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    dateDay: {
      fontSize: 18,
      lineHeight: 21,
      color: colors.primary,
      fontFamily: 'Inter_700Bold',
    },
    dateMonth: {
      fontSize: 9,
      lineHeight: 12,
      color: colors.secondaryForeground,
      letterSpacing: 0.5,
      fontFamily: 'Inter_600SemiBold',
    },
    sessionDetails: { flex: 1, minWidth: 0 },
    sessionTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    sessionHeaderActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    sessionTitle: {
      flex: 1,
      color: colors.foreground,
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
    },
    sessionHeaderButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sessionMeta: {
      color: colors.mutedForeground,
      fontSize: 11,
      marginTop: 3,
      fontFamily: 'Inter_400Regular',
    },
    editSessionPanel: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      padding: 10,
      gap: 8,
    },
    editSessionLabel: {
      color: colors.mutedForeground,
      fontSize: 9,
      letterSpacing: 0.7,
      fontFamily: 'Inter_600SemiBold',
    },
    editDateButton: {
      minHeight: 41,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: colors.input,
      borderRadius: 11,
      backgroundColor: colors.card,
    },
    editDateText: {
      flex: 1,
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
    },
    editHoursRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    editSessionActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 8,
      marginTop: 2,
    },
    editCancelButton: {
      minHeight: 38,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    editCancelText: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    editSaveButton: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 12,
      borderRadius: 11,
      backgroundColor: colors.primary,
    },
    editSaveText: {
      color: colors.primaryForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    deleteConfirmPanel: {
      backgroundColor: colors.accent,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      padding: 11,
      gap: 5,
    },
    deleteConfirmTitle: {
      color: colors.destructive,
      fontSize: 12,
      fontFamily: 'Inter_700Bold',
    },
    deleteConfirmMessage: {
      color: colors.accentForeground,
      fontSize: 10,
      lineHeight: 15,
      fontFamily: 'Inter_400Regular',
    },
    deleteConfirmActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 7,
      marginTop: 4,
    },
    deleteCancelButton: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    deleteCancelText: {
      color: colors.accentForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    deleteConfirmButton: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 10,
      borderRadius: 10,
      backgroundColor: colors.destructive,
    },
    deleteConfirmButtonText: {
      color: colors.primaryForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    plannedBunkTag: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 5,
      marginTop: 6,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.accent,
    },
    plannedBunkTagText: {
      color: colors.accentForeground,
      fontSize: 9,
      fontFamily: 'Inter_600SemiBold',
    },
    afterExamText: {
      color: colors.mutedForeground,
      fontSize: 9,
      marginTop: 5,
      fontFamily: 'Inter_400Regular',
    },
    overdueText: {
      color: colors.accentForeground,
      fontSize: 9,
      lineHeight: 13,
      marginTop: 5,
      fontFamily: 'Inter_600SemiBold',
    },
    loggedLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
    loggedText: { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
    attendedText: { color: colors.primary },
    missedText: { color: colors.destructive },
    sessionActions: { flexDirection: 'row', gap: 8 },
    planBunkButton: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 7,
      paddingHorizontal: 10,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    planBunkButtonActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    planBunkText: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: 'Inter_600SemiBold',
    },
    planBunkTextActive: { color: colors.accentForeground },
    attendedButton: {
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
      borderRadius: 11,
      paddingVertical: 10,
    },
    attendedButtonText: {
      color: colors.primary,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    missedButton: {
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
      borderRadius: 11,
      paddingVertical: 10,
    },
    missedButtonText: {
      color: colors.accentForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    undoButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      paddingVertical: 4,
    },
    undoText: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Inter_500Medium',
    },
    emptyState: {
      alignItems: 'center',
      paddingHorizontal: 24,
      paddingVertical: 27,
      borderRadius: 19,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    emptyIcon: {
      width: 46,
      height: 46,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
      marginBottom: 12,
    },
    emptyTitle: {
      color: colors.foreground,
      fontSize: 15,
      fontFamily: 'Inter_700Bold',
    },
    emptyText: {
      color: colors.mutedForeground,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
      maxWidth: 245,
      fontFamily: 'Inter_400Regular',
    },
    emptyAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginTop: 17,
      paddingVertical: 8,
      paddingHorizontal: 10,
    },
    emptyActionText: {
      color: colors.primary,
      fontSize: 12,
      fontFamily: 'Inter_600SemiBold',
    },
    calendarOverlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 24,
    },
    calendarBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.foreground,
      opacity: 0.48,
    },
    calendarCard: {
      width: '100%',
      maxWidth: 440,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 22,
      padding: 17,
      gap: 14,
    },
    calendarHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    calendarHeaderCopy: { flex: 1, gap: 3 },
    calendarTitle: {
      color: colors.foreground,
      fontSize: 17,
      fontFamily: 'Inter_700Bold',
    },
    calendarHint: {
      color: colors.mutedForeground,
      fontSize: 10,
      lineHeight: 14,
      fontFamily: 'Inter_400Regular',
    },
    calendarCloseButton: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
    },
    calendarMonthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    calendarMonthTitle: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: 'Inter_700Bold',
    },
    calendarNavButton: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.secondary,
    },
    calendarNavDisabled: { opacity: 0.42 },
    calendarWeekHeader: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    calendarWeekday: {
      width: '14.2857%',
      textAlign: 'center',
      color: colors.mutedForeground,
      fontSize: 9,
      fontFamily: 'Inter_600SemiBold',
    },
    calendarGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    calendarDaySlot: {
      width: '14.2857%',
      aspectRatio: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    calendarDayButton: { borderRadius: 13 },
    calendarDaySelected: { backgroundColor: colors.primary },
    calendarDayDisabled: { opacity: 0.38 },
    calendarDayText: {
      color: colors.foreground,
      fontSize: 12,
      fontFamily: 'Inter_500Medium',
    },
    calendarDayTextSelected: {
      color: colors.primaryForeground,
      fontFamily: 'Inter_700Bold',
    },
    calendarDayTextDisabled: { color: colors.mutedForeground },
    calendarSelectedDot: {
      position: 'absolute',
      bottom: 5,
      width: 3,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.primaryForeground,
    },
    calendarFooter: { gap: 9 },
    calendarFooterActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 8,
    },
    calendarSelectionText: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: 'Inter_500Medium',
    },
    calendarCancelButton: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 13,
    },
    calendarCancelText: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    calendarApplyButton: {
      minHeight: 40,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: 11,
      paddingHorizontal: 15,
    },
    calendarApplyDisabled: { opacity: 0.45 },
    calendarApplyText: {
      color: colors.primaryForeground,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
    },
    calendarSingleFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingTop: 2,
    },
    pressed: { opacity: 0.72 },
  });
}