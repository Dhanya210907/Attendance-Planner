import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

const STORAGE_KEY = '@attendance-planner/data-v1';

export type SessionStatus = 'scheduled' | 'attended' | 'missed';

export type CalculationRecord = {
  id: string;
  createdAt: number;
  heldHours: number;
  attendedHours: number;
  attendancePercent: number;
  safeToMissHours: number;
  hoursToTarget: number;
};

export type ClassSession = {
  id: string;
  subjectId: string;
  title: string;
  date: string;
  hours: number;
  previousHeldHours: number;
  previousAttendedHours: number;
  status: SessionStatus;
  plannedBunk: boolean;
};

export type SubjectScheduleInput = {
  title: string;
  previousHeldHours: number;
  previousAttendedHours: number;
  classes: { date: string; hours: number }[];
};

type AttendanceData = {
  heldHours: number;
  attendedHours: number;
  sessions: ClassSession[];
  calculationHistory: CalculationRecord[];
  examDate: string | null;
};

type StoredClassSession = Omit<
  ClassSession,
  'plannedBunk' | 'subjectId' | 'previousHeldHours' | 'previousAttendedHours'
> &
  Partial<
    Pick<
      ClassSession,
      'plannedBunk' | 'subjectId' | 'previousHeldHours' | 'previousAttendedHours'
    >
  >;

type StoredAttendanceData = Omit<
  AttendanceData,
  'calculationHistory' | 'examDate' | 'sessions'
> & {
  calculationHistory?: CalculationRecord[];
  examDate?: string | null;
  sessions: StoredClassSession[];
};

type AttendanceContextValue = AttendanceData & {
  isReady: boolean;
  storageError: string | null;
  setTotals: (heldHours: number, attendedHours: number) => void;
  recordCalculation: (heldHours: number, attendedHours: number) => void;
  clearCalculationHistory: () => void;
  setExamDate: (examDate: string | null) => void;
  addSubjectSessions: (subject: SubjectScheduleInput) => void;
  setPlannedBunk: (id: string, plannedBunk: boolean) => void;
  setSessionStatus: (id: string, status: SessionStatus) => void;
  updateSessionDetails: (id: string, date: string, hours: number) => void;
  removeSession: (id: string) => void;
};

const initialData: AttendanceData = {
  heldHours: 0,
  attendedHours: 0,
  sessions: [],
  calculationHistory: [],
  examDate: null,
};

const AttendanceContext = createContext<AttendanceContextValue | null>(null);
const ATTENDANCE_TARGET = 0.75;

function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function isValidData(value: unknown): value is StoredAttendanceData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StoredAttendanceData>;
  const validHistory =
    candidate.calculationHistory === undefined ||
    (Array.isArray(candidate.calculationHistory) &&
      candidate.calculationHistory.every(
        (record) =>
          record &&
          typeof record.id === 'string' &&
          typeof record.createdAt === 'number' &&
          Number.isFinite(record.createdAt) &&
          typeof record.heldHours === 'number' &&
          Number.isFinite(record.heldHours) &&
          typeof record.attendedHours === 'number' &&
          Number.isFinite(record.attendedHours) &&
          typeof record.attendancePercent === 'number' &&
          Number.isFinite(record.attendancePercent) &&
          typeof record.safeToMissHours === 'number' &&
          Number.isFinite(record.safeToMissHours) &&
          typeof record.hoursToTarget === 'number' &&
          Number.isFinite(record.hoursToTarget),
      ));
  return (
    typeof candidate.heldHours === 'number' &&
    Number.isFinite(candidate.heldHours) &&
    candidate.heldHours >= 0 &&
    typeof candidate.attendedHours === 'number' &&
    Number.isFinite(candidate.attendedHours) &&
    candidate.attendedHours >= 0 &&
    candidate.attendedHours <= candidate.heldHours &&
    validHistory &&
    (candidate.examDate === undefined ||
      candidate.examDate === null ||
      (typeof candidate.examDate === 'string' &&
        isValidDateKey(candidate.examDate))) &&
    Array.isArray(candidate.sessions) &&
    candidate.sessions.every(
      (session) =>
        session &&
        typeof session.id === 'string' &&
        typeof session.title === 'string' &&
        typeof session.date === 'string' &&
        isValidDateKey(session.date) &&
        typeof session.hours === 'number' &&
        Number.isFinite(session.hours) &&
        session.hours > 0 &&
        (session.subjectId === undefined ||
          typeof session.subjectId === 'string') &&
        ((session.previousHeldHours === undefined &&
          session.previousAttendedHours === undefined) ||
          (typeof session.previousHeldHours === 'number' &&
            Number.isFinite(session.previousHeldHours) &&
            session.previousHeldHours >= 0 &&
            typeof session.previousAttendedHours === 'number' &&
            Number.isFinite(session.previousAttendedHours) &&
            session.previousAttendedHours >= 0 &&
            session.previousAttendedHours <= session.previousHeldHours)) &&
        (session.plannedBunk === undefined ||
          typeof session.plannedBunk === 'boolean') &&
        ['scheduled', 'attended', 'missed'].includes(session.status),
    )
  );
}

export function AttendanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [data, setData] = useState<AttendanceData>(initialData);
  const [isReady, setIsReady] = useState(false);
  const [canPersist, setCanPersist] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isValidData(parsed)) {
            throw new Error('Saved attendance data has an invalid format.');
          }
          setData({
            ...parsed,
            calculationHistory: parsed.calculationHistory ?? [],
            examDate: parsed.examDate ?? null,
            sessions: parsed.sessions.map((session) => ({
              ...session,
              subjectId:
                session.subjectId ??
                `legacy-${session.title.trim().toLocaleLowerCase()}`,
              previousHeldHours: session.previousHeldHours ?? 0,
              previousAttendedHours: session.previousAttendedHours ?? 0,
              plannedBunk: session.plannedBunk ?? false,
            })),
          });
        }
        setCanPersist(true);
        setIsReady(true);
      })
      .catch(() => {
        if (!active) return;
        setStorageError(
          'Saved data could not be loaded. Changes may not be saved on this device.',
        );
        setIsReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady || !canPersist) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {
      setStorageError(
        'Your latest changes could not be saved. Check device storage and try again.',
      );
    });
  }, [data, isReady, canPersist]);

  const setTotals = useCallback((heldHours: number, attendedHours: number) => {
    setData((current) => ({
      ...current,
      heldHours,
      attendedHours,
    }));
  }, []);

  const recordCalculation = useCallback(
    (heldHours: number, attendedHours: number) => {
      const attendancePercent =
        heldHours > 0 ? (attendedHours / heldHours) * 100 : 0;
      const onTarget = heldHours > 0 && attendancePercent >= 75;
      const record: CalculationRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        createdAt: Date.now(),
        heldHours,
        attendedHours,
        attendancePercent,
        safeToMissHours: onTarget
          ? Math.max(0, attendedHours / ATTENDANCE_TARGET - heldHours)
          : 0,
        hoursToTarget:
          heldHours > 0 && !onTarget
            ? Math.max(
                0,
                (ATTENDANCE_TARGET * heldHours - attendedHours) /
                  (1 - ATTENDANCE_TARGET),
              )
            : 0,
      };
      setData((current) => ({
        ...current,
        heldHours,
        attendedHours,
        calculationHistory: [record, ...current.calculationHistory].slice(
          0,
          15,
        ),
      }));
    },
    [],
  );

  const clearCalculationHistory = useCallback(() => {
    setData((current) => ({ ...current, calculationHistory: [] }));
  }, []);

  const setExamDate = useCallback((examDate: string | null) => {
    setData((current) => ({ ...current, examDate }));
  }, []);

  const addSubjectSessions = useCallback(
    (subject: SubjectScheduleInput) => {
      const subjectId = `subject-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const newSessions: ClassSession[] = subject.classes.map((classSession) => ({
        ...classSession,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        subjectId,
        title: subject.title,
        previousHeldHours: subject.previousHeldHours,
        previousAttendedHours: subject.previousAttendedHours,
        status: 'scheduled',
        plannedBunk: false,
      }));
      setData((current) => ({
        ...current,
        sessions: [...current.sessions, ...newSessions],
      }));
    },
    [],
  );

  const setPlannedBunk = useCallback(
    (id: string, plannedBunk: boolean) => {
      setData((current) => {
        const session = current.sessions.find((item) => item.id === id);
        if (!session || session.status !== 'scheduled') return current;
        return {
          ...current,
          sessions: current.sessions.map((item) =>
            item.id === id ? { ...item, plannedBunk } : item,
          ),
        };
      });
    },
    [],
  );

  const setSessionStatus = useCallback(
    (id: string, status: SessionStatus) => {
      setData((current) => {
        const session = current.sessions.find((item) => item.id === id);
        if (!session || session.status === status) return current;

        const wasRecorded = session.status !== 'scheduled';
        const willBeRecorded = status !== 'scheduled';
        const heldDelta =
          (willBeRecorded ? session.hours : 0) -
          (wasRecorded ? session.hours : 0);
        const attendedDelta =
          (status === 'attended' ? session.hours : 0) -
          (session.status === 'attended' ? session.hours : 0);

        return {
          ...current,
          heldHours: Math.max(0, current.heldHours + heldDelta),
          attendedHours: Math.max(0, current.attendedHours + attendedDelta),
          sessions: current.sessions.map((item) =>
            item.id === id
              ? { ...item, status, plannedBunk: false }
              : item,
          ),
        };
      });
    },
    [],
  );

  const updateSessionDetails = useCallback(
    (id: string, date: string, hours: number) => {
      if (!isValidDateKey(date) || !Number.isFinite(hours) || hours <= 0) return;
      setData((current) => {
        const session = current.sessions.find((item) => item.id === id);
        if (!session) return current;
        const hoursDelta = hours - session.hours;
        const recorded = session.status !== 'scheduled';
        const heldHours = Math.max(
          0,
          current.heldHours + (recorded ? hoursDelta : 0),
        );
        const attendedHours = Math.max(
          0,
          current.attendedHours +
            (session.status === 'attended' ? hoursDelta : 0),
        );
        return {
          ...current,
          heldHours,
          attendedHours: Math.min(heldHours, attendedHours),
          sessions: current.sessions.map((item) =>
            item.id === id ? { ...item, date, hours } : item,
          ),
        };
      });
    },
    [],
  );

  const removeSession = useCallback((id: string) => {
    setData((current) => {
      const session = current.sessions.find((item) => item.id === id);
      if (!session) return current;
      const recorded = session.status !== 'scheduled';
      const heldHours = Math.max(
        0,
        current.heldHours - (recorded ? session.hours : 0),
      );
      const attendedHours = Math.max(
        0,
        current.attendedHours -
          (session.status === 'attended' ? session.hours : 0),
      );
      return {
        ...current,
        heldHours,
        attendedHours: Math.min(heldHours, attendedHours),
        sessions: current.sessions.filter((item) => item.id !== id),
      };
    });
  }, []);

  const value = useMemo<AttendanceContextValue>(
    () => ({
      ...data,
      isReady,
      storageError,
      setTotals,
      recordCalculation,
      clearCalculationHistory,
      setExamDate,
      addSubjectSessions,
      setPlannedBunk,
      setSessionStatus,
      updateSessionDetails,
      removeSession,
    }),
    [
      data,
      isReady,
      storageError,
      setTotals,
      recordCalculation,
      clearCalculationHistory,
      setExamDate,
      addSubjectSessions,
      setPlannedBunk,
      setSessionStatus,
      updateSessionDetails,
      removeSession,
    ],
  );

  return (
    <AttendanceContext.Provider value={value}>
      {children}
    </AttendanceContext.Provider>
  );
}

export function useAttendance() {
  const context = useContext(AttendanceContext);
  if (!context) {
    throw new Error('useAttendance must be used inside AttendanceProvider.');
  }
  return context;
}