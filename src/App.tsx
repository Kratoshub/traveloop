import { useEffect, useState } from 'react';
import { activities, cities, communityPosts, defaultProfile, seedTrips } from './data';
import { deleteWorkspace, firebaseReady, loadWorkspace, observeAuthState, requestPasswordReset, saveWorkspace, signIn, signOutCurrentUser, signUp } from './firebaseService';
import type { Activity, City, ChecklistItem, NoteItem, Screen, Trip, TripStop, UserProfile } from './types';

const STORAGE_KEYS = {
  trips: 'traveloop-trips',
  profile: 'traveloop-profile',
  auth: 'traveloop-auth',
  selectedTrip: 'traveloop-selected-trip',
};

const navItems: Array<{ id: Screen; label: string; hint: string }> = [
  { id: 'dashboard', label: 'Dashboard', hint: 'Home' },
  { id: 'my-trips', label: 'My Trips', hint: 'Manage' },
  { id: 'create-trip', label: 'Create Trip', hint: 'Start' },
  { id: 'builder', label: 'Itinerary Builder', hint: 'Stops' },
  { id: 'itinerary', label: 'Itinerary View', hint: 'Plan' },
  { id: 'city-search', label: 'City Search', hint: 'Discover' },
  { id: 'activity-search', label: 'Activity Search', hint: 'Explore' },
  { id: 'budget', label: 'Budget', hint: 'Costs' },
  { id: 'packing', label: 'Packing', hint: 'Checklist' },
  { id: 'community', label: 'Community', hint: 'Share' },
  { id: 'notes', label: 'Notes', hint: 'Journal' },
  { id: 'profile', label: 'Profile', hint: 'Settings' },
  { id: 'analytics', label: 'Admin', hint: 'Insights' },
  { id: 'public', label: 'Public View', hint: 'Read only' },
];

const statusOrder: Trip['status'][] = ['planning', 'upcoming', 'completed'];

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') {
    return fallback;
  }

  const raw = window.localStorage.getItem(key);
  if (!raw) {
    return fallback;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function toMoney(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function formatDate(dateValue: string) {
  return new Date(dateValue).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function daysBetween(startDate: string, endDate: string) {
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  return Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
}

function tripDays(trip: Trip) {
  return daysBetween(trip.startDate, trip.endDate);
}

function tripDurationLabel(trip: Trip) {
  const days = tripDays(trip);
  return `${days} day${days > 1 ? 's' : ''}`;
}

function estimateTripCost(trip: Trip) {
  const stay = trip.stops.reduce((sum, stop) => sum + stop.budget, 0);
  const transport = trip.stops.length * 180;
  const food = tripDays(trip) * 42;
  const buffer = trip.stops.length * 55;
  return {
    stay,
    transport,
    food,
    buffer,
    total: stay + transport + food + buffer,
  };
}

function countActivities(trip: Trip) {
  return trip.stops.reduce((sum, stop) => sum + stop.activities.length, 0);
}

function uniqueCitiesInTrips(trips: Trip[]) {
  return Array.from(new Set(trips.flatMap((trip) => trip.stops.map((stop) => stop.cityName))));
}

function copyText(text: string) {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return Promise.resolve(false);
  }
  return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
}

function Card({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      <header className="card-head">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

function Pill({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'good' | 'warning' | 'accent' }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="progress">
      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

function App() {
  const [isAuthed, setIsAuthed] = useState(() => (firebaseReady ? false : loadJson<boolean>(STORAGE_KEYS.auth, false)));
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [profile, setProfile] = useState<UserProfile>(() => (firebaseReady ? defaultProfile : loadJson(STORAGE_KEYS.profile, defaultProfile)));
  const [trips, setTrips] = useState<Trip[]>(() => (firebaseReady ? seedTrips : loadJson(STORAGE_KEYS.trips, seedTrips)));
  const [selectedTripId, setSelectedTripId] = useState<string>(() => (firebaseReady ? seedTrips[0]?.id ?? '' : loadJson(STORAGE_KEYS.selectedTrip, seedTrips[0]?.id ?? '')));
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [tripForm, setTripForm] = useState({ name: '', startDate: '', endDate: '', description: '', coverPhoto: '' });
  const [builderDraft, setBuilderDraft] = useState({ cityId: '', startDate: '', endDate: '', lodging: '', transport: 'Flight', budget: '650' });
  const [cityQuery, setCityQuery] = useState('');
  const [activityQuery, setActivityQuery] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [checklistDraft, setChecklistDraft] = useState({ label: '', category: 'General' });
  const [publicSlug, setPublicSlug] = useState('');
  const [toast, setToast] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authFieldError, setAuthFieldError] = useState('');
  const [searchStatus, setSearchStatus] = useState<'all' | Trip['status']>('all');
  const [cityRegion, setCityRegion] = useState('All');
  const [activityFilter, setActivityFilter] = useState('All');
  const [planSort, setPlanSort] = useState<'recent' | 'name'>('recent');
  const [firebaseUserId, setFirebaseUserId] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState(firebaseReady ? 'Connecting to Firebase...' : 'Running in local demo mode');
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(!firebaseReady);

  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? trips[0] ?? null;
  const publicTrip = trips.find((trip) => trip.shareSlug === publicSlug) ?? (selectedTrip?.visibility === 'public' ? selectedTrip : trips.find((trip) => trip.visibility === 'public') ?? null);

  useEffect(() => {
    if (firebaseReady) {
      return;
    }
    saveJson(STORAGE_KEYS.trips, trips);
  }, [trips]);

  useEffect(() => {
    if (firebaseReady) {
      return;
    }
    saveJson(STORAGE_KEYS.profile, profile);
  }, [profile]);

  useEffect(() => {
    if (firebaseReady) {
      return;
    }
    saveJson(STORAGE_KEYS.auth, isAuthed);
  }, [isAuthed]);

  useEffect(() => {
    if (firebaseReady) {
      return;
    }
    saveJson(STORAGE_KEYS.selectedTrip, selectedTripId);
  }, [selectedTripId]);

  useEffect(() => {
    if (!firebaseReady) {
      setIsWorkspaceReady(true);
      return;
    }

    let cancelled = false;
    const unsubscribe = observeAuthState((user) => {
      if (cancelled) {
        return;
      }

      if (!user) {
        setFirebaseUserId(null);
        setIsAuthed(false);
        setProfile(defaultProfile);
        setTrips(seedTrips);
        setSelectedTripId(seedTrips[0]?.id ?? '');
        setSyncStatus('Signed out of Firebase');
        setIsWorkspaceReady(true);
        return;
      }

      setFirebaseUserId(user.uid);
      setIsAuthed(true);
      setSyncStatus('Loading workspace from Firestore...');

      loadWorkspace(user.uid)
        .then((workspace) => {
          if (cancelled) {
            return;
          }

          if (workspace) {
            setProfile(workspace.profile ?? { ...defaultProfile, name: user.displayName ?? defaultProfile.name, email: user.email ?? defaultProfile.email });
            setTrips(workspace.trips?.length ? workspace.trips : seedTrips);
            setSelectedTripId(workspace.selectedTripId || workspace.trips?.[0]?.id || seedTrips[0]?.id || '');
          } else {
            const nextProfile = {
              ...defaultProfile,
              name: user.displayName ?? defaultProfile.name,
              email: user.email ?? defaultProfile.email,
              avatarInitials: (user.displayName ?? defaultProfile.name)
                .split(' ')
                .map((piece) => piece[0])
                .slice(0, 2)
                .join('')
                .toUpperCase(),
            };

            setProfile(nextProfile);
            setTrips(seedTrips);
            setSelectedTripId(seedTrips[0]?.id ?? '');
            saveWorkspace(user.uid, { profile: nextProfile, trips: seedTrips, selectedTripId: seedTrips[0]?.id ?? '' }).catch(() => undefined);
          }

          setSyncStatus(`Synced with Firebase as ${user.email ?? 'signed-in user'}`);
          setIsWorkspaceReady(true);
        })
        .catch(() => {
          if (!cancelled) {
            setSyncStatus('Connected to Firebase, but the workspace could not be loaded.');
            setIsWorkspaceReady(true);
          }
        });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!firebaseReady || !firebaseUserId || !isAuthed || !isWorkspaceReady) {
      return;
    }

    const timer = window.setTimeout(() => {
      saveWorkspace(firebaseUserId, {
        profile,
        trips,
        selectedTripId,
      }).catch(() => {
        setSyncStatus('Firebase sync failed. Check your project credentials.');
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [profile, trips, selectedTripId, isAuthed, firebaseUserId, isWorkspaceReady]);

  useEffect(() => {
    if (selectedTrip?.shareSlug) {
      setPublicSlug(selectedTrip.shareSlug);
    }
  }, [selectedTrip?.shareSlug]);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedTripCost = selectedTrip ? estimateTripCost(selectedTrip) : null;
  const dashboardTrips = [...trips].sort((a, b) => (planSort === 'recent' ? Date.parse(b.createdAt) - Date.parse(a.createdAt) : a.name.localeCompare(b.name)));
  const filteredTrips = dashboardTrips.filter((trip) => (searchStatus === 'all' ? true : trip.status === searchStatus));
  const publicTrips = trips.filter((trip) => trip.visibility === 'public');
  const totalBudget = trips.reduce((sum, trip) => sum + estimateTripCost(trip).total, 0);
  const checklistTotal = trips.reduce((sum, trip) => sum + trip.checklist.length, 0);
  const checklistPacked = trips.reduce((sum, trip) => sum + trip.checklist.filter((item) => item.packed).length, 0);
  const packedRate = checklistTotal ? Math.round((checklistPacked / checklistTotal) * 100) : 0;

  const adminStats = {
    trips: trips.length,
    publicTrips: publicTrips.length,
    uniqueCities: uniqueCitiesInTrips(trips).length,
    packedRate: Number.isFinite(packedRate) ? packedRate : 0,
    averageBudget: trips.length ? Math.round(totalBudget / trips.length) : 0,
    topCity: uniqueCitiesInTrips(trips)[0] ?? 'None',
  };

  if (firebaseReady && !isWorkspaceReady) {
    return (
      <div className="loading-screen">
        <div className="loading-card">
          <div className="auth-mark">T</div>
          <h1>Traveloop</h1>
          <p style={{ fontSize: '0.9rem', color: '#00A8E8', fontWeight: 600, marginBottom: '16px', letterSpacing: '0.05em' }}>Explore. Plan. Experience.</p>
          <p>{syncStatus}</p>
          <div className="loading-bar">
            <span />
          </div>
        </div>
      </div>
    );
  }

  function triggerToast(message: string) {
    setToast(message);
  }

  function showAuthNotice(message: string) {
    setAuthNotice(message);
    triggerToast(message);
  }

  function resetAuthMessages() {
    setAuthNotice('');
    setAuthFieldError('');
  }

  function switchAuthMode(nextMode: 'login' | 'signup') {
    setAuthMode(nextMode);
    resetAuthMessages();
  }

  function validateAuthForm() {
    const email = authForm.email.trim();
    const password = authForm.password.trim();

    if (!email) {
      return 'Email is required.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return 'Enter a valid email address.';
    }

    if (!password) {
      return 'Password is required.';
    }

    if (authMode === 'signup' && !authForm.name.trim()) {
      return 'Full name is required for registration.';
    }

    return '';
  }

  function describeFirebaseAuthError(error: unknown, fallbackMessage: string) {
    if (!(error instanceof Error)) {
      return fallbackMessage;
    }

    const code = (error as Error & { code?: string }).code;
    switch (code) {
      case 'auth/user-not-found':
      case 'auth/invalid-credential':
        return 'No account found for that email. Create an account first or check the email address.';
      case 'auth/wrong-password':
        return 'Incorrect password. Please try again.';
      case 'auth/email-already-in-use':
        return 'This email is already registered. Log in instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use a stronger password.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/network-request-failed':
        return 'Network error. Check your connection and try again.';
      case 'auth/configuration-not-found':
        return 'Firebase is not properly configured. Please check your environment variables and Firebase project settings.';
      default:
        return error.message || fallbackMessage;
    }
  }

  async function handleAuthSubmit(event: React.FormEvent) {
    event.preventDefault();
    const validationMessage = validateAuthForm();
    if (validationMessage) {
      setAuthFieldError(validationMessage);
      setAuthNotice(validationMessage);
      return;
    }

    setAuthFieldError('');
    if (firebaseReady) {
      try {
        setSyncStatus('Authenticating with Firebase...');

        if (authMode === 'signup') {
          const user = await signUp(authForm.email, authForm.password, authForm.name);
          const nextProfile = {
            ...defaultProfile,
            name: authForm.name || user.displayName || defaultProfile.name,
            email: authForm.email || user.email || defaultProfile.email,
            avatarInitials: (authForm.name || user.displayName || defaultProfile.name)
              .split(' ')
              .map((piece) => piece[0])
              .slice(0, 2)
              .join('')
              .toUpperCase(),
          };

          setFirebaseUserId(user.uid);
          setProfile(nextProfile);
          setTrips(seedTrips);
          setSelectedTripId(seedTrips[0]?.id ?? '');
          setIsAuthed(true);
          setIsWorkspaceReady(true);
          await saveWorkspace(user.uid, {
            profile: nextProfile,
            trips: seedTrips,
            selectedTripId: seedTrips[0]?.id ?? '',
          });
          showAuthNotice(`Registration successful. Welcome, ${nextProfile.name}.`);
        } else {
          await signIn(authForm.email, authForm.password);
          showAuthNotice(`Login successful. Welcome back, ${authForm.email}.`);
        }

        setScreen('dashboard');
        return;
      } catch (error) {
        const message = describeFirebaseAuthError(error, 'Firebase authentication failed.');
        showAuthNotice(message);
        setSyncStatus('Firebase sign-in failed. Check your project settings.');
        return;
      }
    }

    setIsAuthed(true);
    if (authMode === 'signup') {
      const localDisplayName = authForm.name || defaultProfile.name;
      setProfile((current) => ({
        ...current,
        name: authForm.name || current.name,
        email: authForm.email || current.email,
        avatarInitials: (authForm.name || current.name)
          .split(' ')
          .map((piece) => piece[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
      }));
      showAuthNotice(`Registration successful. Welcome, ${localDisplayName}.`);
    } else {
      showAuthNotice(`Login successful. Welcome back, ${authForm.email || 'traveler'}.`);
    }
    setScreen('dashboard');
  }

  function handleCreateTrip(event: React.FormEvent) {
    event.preventDefault();
    if (!tripForm.name || !tripForm.startDate || !tripForm.endDate) {
      triggerToast('Trip name, start date, and end date are required.');
      return;
    }

    const newTrip: Trip = {
      id: uid('trip'),
      name: tripForm.name,
      description: tripForm.description,
      coverPhoto:
        tripForm.coverPhoto ||
        'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80',
      startDate: tripForm.startDate,
      endDate: tripForm.endDate,
      status: 'planning',
      visibility: 'private',
      destinationCount: 0,
      createdAt: new Date().toISOString(),
      shareSlug: `${tripForm.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().getFullYear()}`,
      stops: [],
      checklist: [],
      notes: [],
    };

    setTrips((current) => [newTrip, ...current]);
    setSelectedTripId(newTrip.id);
    setTripForm({ name: '', startDate: '', endDate: '', description: '', coverPhoto: '' });
    setScreen('builder');
    triggerToast('Trip created. Start adding stops now.');
  }

  function updateSelectedTrip(updater: (trip: Trip) => Trip) {
    if (!selectedTrip) {
      return;
    }
    setTrips((current) => current.map((trip) => (trip.id === selectedTrip.id ? updater(trip) : trip)));
  }

  function addStop() {
    if (!selectedTrip || !builderDraft.cityId || !builderDraft.startDate || !builderDraft.endDate) {
      triggerToast('Select a city and dates to add a stop.');
      return;
    }

    const city = cities.find((item) => item.id === builderDraft.cityId);
    if (!city) {
      return;
    }

    const newStop: TripStop = {
      id: uid('stop'),
      cityId: city.id,
      cityName: city.name,
      country: city.country,
      startDate: builderDraft.startDate,
      endDate: builderDraft.endDate,
      lodging: builderDraft.lodging || `${city.name} central stay`,
      transport: builderDraft.transport,
      activities: [],
      budget: Number(builderDraft.budget || 0),
    };

    updateSelectedTrip((trip) => ({
      ...trip,
      status: 'upcoming',
      destinationCount: trip.stops.length + 1,
      stops: [...trip.stops, newStop].sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate)),
    }));
    setBuilderDraft({ cityId: '', startDate: '', endDate: '', lodging: '', transport: 'Flight', budget: '650' });
    triggerToast(`Added ${city.name} to the trip.`);
  }

  function updateStop(stopId: string, patch: Partial<TripStop>) {
    updateSelectedTrip((trip) => ({
      ...trip,
      stops: trip.stops.map((stop) => (stop.id === stopId ? { ...stop, ...patch } : stop)),
    }));
  }

  function moveStop(stopId: string, direction: -1 | 1) {
    if (!selectedTrip) {
      return;
    }
    const index = selectedTrip.stops.findIndex((stop) => stop.id === stopId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= selectedTrip.stops.length) {
      return;
    }

    const reordered = [...selectedTrip.stops];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    updateSelectedTrip((trip) => ({ ...trip, stops: reordered }));
  }

  function addActivityToStop(stopId: string, activity: Activity) {
    updateSelectedTrip((trip) => ({
      ...trip,
      stops: trip.stops.map((stop) =>
        stop.id === stopId && !stop.activities.includes(activity.name)
          ? { ...stop, activities: [...stop.activities, activity.name] }
          : stop,
      ),
    }));
    triggerToast(`${activity.name} added.`);
  }

  function addCityToTrip(city: City) {
    if (!selectedTrip) {
      triggerToast('Create or select a trip first.');
      return;
    }

    const lastStopDate = selectedTrip.stops.at(-1)?.endDate ?? selectedTrip.startDate;
    const nextStart = lastStopDate;
    const nextEnd = new Date(Date.parse(nextStart) + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    updateSelectedTrip((trip) => ({
      ...trip,
      status: 'upcoming',
      destinationCount: trip.stops.length + 1,
      stops: [
        ...trip.stops,
        {
          id: uid('stop'),
          cityId: city.id,
          cityName: city.name,
          country: city.country,
          startDate: nextStart,
          endDate: nextEnd,
          lodging: `${city.name} city stay`,
          transport: 'Flight',
          activities: [],
          budget: Math.round(city.costIndex * 16),
        },
      ],
    }));
    setScreen('builder');
    triggerToast(`${city.name} added to your itinerary.`);
  }

  function addChecklistItem() {
    if (!selectedTrip || !checklistDraft.label.trim()) {
      return;
    }
    const item: ChecklistItem = {
      id: uid('cl'),
      label: checklistDraft.label.trim(),
      category: checklistDraft.category,
      packed: false,
    };
    updateSelectedTrip((trip) => ({ ...trip, checklist: [...trip.checklist, item] }));
    setChecklistDraft({ label: '', category: 'General' });
  }

  function addNote() {
    if (!selectedTrip || !noteDraft.trim()) {
      return;
    }
    const nextBody = noteDraft.trim();
    if (editingNoteId) {
      updateSelectedTrip((trip) => ({
        ...trip,
        notes: trip.notes.map((note) => (note.id === editingNoteId ? { ...note, body: nextBody } : note)),
      }));
      setEditingNoteId(null);
      triggerToast('Note updated.');
    } else {
      const note: NoteItem = {
        id: uid('note'),
        body: nextBody,
        createdAt: new Date().toISOString(),
      };
      updateSelectedTrip((trip) => ({ ...trip, notes: [note, ...trip.notes] }));
      triggerToast('Note saved.');
    }
    setNoteDraft('');
  }

  function editNote(note: NoteItem) {
    setNoteDraft(note.body);
    setEditingNoteId(note.id);
  }

  function deleteNote(noteId: string) {
    updateSelectedTrip((trip) => ({ ...trip, notes: trip.notes.filter((note) => note.id !== noteId) }));
    if (editingNoteId === noteId) {
      setEditingNoteId(null);
      setNoteDraft('');
    }
  }

  function removeTrip(tripId: string) {
    setTrips((current) => current.filter((trip) => trip.id !== tripId));
    if (selectedTripId === tripId) {
      const nextTrip = trips.find((trip) => trip.id !== tripId);
      setSelectedTripId(nextTrip?.id ?? '');
    }
    triggerToast('Trip deleted.');
  }

  function togglePack(itemId: string) {
    updateSelectedTrip((trip) => ({
      ...trip,
      checklist: trip.checklist.map((item) => (item.id === itemId ? { ...item, packed: !item.packed } : item)),
    }));
  }

  function toggleVisibility() {
    updateSelectedTrip((trip) => ({ ...trip, visibility: trip.visibility === 'public' ? 'private' : 'public' }));
  }

  function resetChecklist() {
    updateSelectedTrip((trip) => ({
      ...trip,
      checklist: trip.checklist.map((item) => ({ ...item, packed: false })),
    }));
    triggerToast('Checklist reset.');
  }

  async function clearAccount() {
    if (firebaseReady && firebaseUserId) {
      await deleteWorkspace(firebaseUserId).catch(() => undefined);
      await signOutCurrentUser().catch(() => undefined);
      setSyncStatus('Firebase workspace cleared.');
    } else if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEYS.trips);
      window.localStorage.removeItem(STORAGE_KEYS.profile);
      window.localStorage.removeItem(STORAGE_KEYS.auth);
      window.localStorage.removeItem(STORAGE_KEYS.selectedTrip);
    }

    setTrips(seedTrips);
    setProfile(defaultProfile);
    setSelectedTripId(seedTrips[0]?.id ?? '');
    setIsAuthed(false);
    setFirebaseUserId(null);
    setScreen('dashboard');
    showAuthNotice('Session ended. You have been logged out successfully.');
  }

  function setTripVisibilityToPublic() {
    updateSelectedTrip((trip) => ({ ...trip, visibility: 'public' }));
  }

  async function handleCopyLink() {
    if (!selectedTrip) {
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}?share=${selectedTrip.shareSlug}`;
    const copied = await copyText(url);
    triggerToast(copied ? 'Public link copied.' : `Public link: ${url}`);
  }

  function setTripFromCommunity(tripId: string) {
    const communityTrip = trips.find((trip) => trip.id === tripId);
    if (communityTrip) {
      setSelectedTripId(communityTrip.id);
      setPublicSlug(communityTrip.shareSlug);
      setScreen('public');
    }
  }

  function publicTripUrl(trip: Trip | null) {
    return trip ? `${window.location.origin}${window.location.pathname}?share=${trip.shareSlug}` : '';
  }

  const filteredCities = cities.filter((city) => {
    const regionMatches = cityRegion === 'All' || city.region === cityRegion;
    const query = cityQuery.trim().toLowerCase();
    const queryMatches = !query || city.name.toLowerCase().includes(query) || city.country.toLowerCase().includes(query) || city.tags.some((tag) => tag.toLowerCase().includes(query));
    return regionMatches && queryMatches;
  });

  const filteredActivities = activities.filter((activity) => {
    const query = activityQuery.trim().toLowerCase();
    const categoryMatches = activityFilter === 'All' || activity.category === activityFilter;
    const queryMatches = !query || activity.name.toLowerCase().includes(query) || activity.city.toLowerCase().includes(query) || activity.description.toLowerCase().includes(query);
    return categoryMatches && queryMatches;
  });

  const itineraryItems = selectedTrip
    ? selectedTrip.stops.flatMap((stop) => {
        const duration = daysBetween(stop.startDate, stop.endDate);
        const cityActivities = stop.activities.length ? stop.activities : ['Plan arrival and check-in'];
        return Array.from({ length: duration }).map((_, index) => ({
          id: `${stop.id}-${index}`,
          day: index + 1,
          city: stop.cityName,
          country: stop.country,
          activity: cityActivities[index % cityActivities.length],
          startDate: stop.startDate,
          endDate: stop.endDate,
          lodging: stop.lodging,
          transport: stop.transport,
        }));
      })
    : [];

  function renderAuthScreen() {
    return (
      <div className="auth-screen">
        <div className="auth-brand">
          <div className="auth-mark">T</div>
          <h1>Traveloop</h1>
          <p style={{ fontSize: '0.95rem', color: '#00A8E8', fontWeight: 600, marginBottom: '12px', letterSpacing: '0.05em' }}>Explore. Plan. Experience.</p>
          <p>Personalized travel planning for multi-city trips, budgets, notes, and sharing.</p>
          <div className="auth-samples">
            <Pill tone="accent">Itinerary Builder</Pill>
            <Pill tone="good">Budget Tracking</Pill>
            <Pill tone="warning">Public Sharing</Pill>
          </div>
        </div>

        <Card title={authMode === 'login' ? 'Login' : 'Create your account'} subtitle={firebaseReady ? 'Secure sign-in with Firebase Auth and Firestore sync.' : 'Running in local demo mode until Firebase env vars are added.'}>
          {authNotice ? <div className="auth-banner">{authNotice}</div> : null}
          <form className="stack" onSubmit={handleAuthSubmit}>
            {authMode === 'signup' ? (
              <label className="field">
                <span>Full name</span>
                <input value={authForm.name} onChange={(event) => setAuthForm((current) => ({ ...current, name: event.target.value }))} placeholder="Taylor Explorer" />
              </label>
            ) : null}
            <label className="field">
              <span>Email address</span>
              <input value={authForm.email} onChange={(event) => setAuthForm((current) => ({ ...current, email: event.target.value }))} placeholder="you@example.com" type="email" />
            </label>
            <label className="field">
              <span>Password</span>
              <input value={authForm.password} onChange={(event) => setAuthForm((current) => ({ ...current, password: event.target.value }))} placeholder="••••••••" type="password" />
            </label>
            {authFieldError ? <div className="auth-field-error">{authFieldError}</div> : null}
            <button className="primary-btn" type="submit">
              {authMode === 'login' ? 'Login' : 'Register now'}
            </button>
            <button className="ghost-btn" type="button" onClick={() => switchAuthMode(authMode === 'login' ? 'signup' : 'login')}>
              {authMode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Login'}
            </button>
            <button className="ghost-btn" type="button" onClick={async () => {
              if (!firebaseReady) {
                triggerToast('Add Firebase env vars to enable password reset.');
                return;
              }

              if (!authForm.email) {
                triggerToast('Enter your email first.');
                return;
              }

              try {
                await requestPasswordReset(authForm.email);
                triggerToast('Password reset email sent.');
              } catch (error) {
                const message = error instanceof Error ? error.message : 'Password reset failed.';
                triggerToast(message);
              }
            }}>Forgot password?</button>
          </form>
        </Card>
      </div>
    );
  }

  function renderDashboard() {
    return (
      <div className="grid-layout">
        <Card title="Dashboard" subtitle="Welcome back. Plan, compare, and share trips from one place.">
          <div className="hero-banner">
            <div>
              <p className="eyebrow">Quick actions</p>
              <h3>Build a trip that actually fits your route, budget, and timing.</h3>
              <div className="action-row">
                <button className="primary-btn" onClick={() => setScreen('create-trip')}>Plan new trip</button>
                <button className="secondary-btn" onClick={() => setScreen('builder')}>Open itinerary builder</button>
              </div>
            </div>
            <div className="hero-stats">
              <div><strong>{trips.length}</strong><span>Trips</span></div>
              <div><strong>{uniqueCitiesInTrips(trips).length}</strong><span>Cities</span></div>
              <div><strong>{countActivities(selectedTrip ?? trips[0] ?? seedTrips[0])}</strong><span>Activities</span></div>
            </div>
          </div>
        </Card>

        <div className="two-up">
          <Card title="Recent trips" subtitle="Created locally in this demo.">
            <div className="stack compact">
              {dashboardTrips.slice(0, 3).map((trip) => (
                <button key={trip.id} className={`trip-chip ${selectedTripId === trip.id ? 'active' : ''}`} onClick={() => setSelectedTripId(trip.id)}>
                  <span>
                    <strong>{trip.name}</strong>
                    <small>{tripDurationLabel(trip)} · {trip.destinationCount} destination{trip.destinationCount === 1 ? '' : 's'}</small>
                  </span>
                  <Pill tone={trip.visibility === 'public' ? 'good' : 'neutral'}>{trip.status}</Pill>
                </button>
              ))}
            </div>
          </Card>

          <Card title="Budget snapshot" subtitle={selectedTrip?.name ?? 'Select a trip to inspect costs'}>
            {selectedTripCost ? (
              <div className="budget-snapshot">
                <div className="budget-ring">
                  <strong>{toMoney(selectedTripCost.total)}</strong>
                  <span>Estimated</span>
                </div>
                <div className="stack compact">
                  <Metric label="Stay" value={toMoney(selectedTripCost.stay)} />
                  <Metric label="Transport" value={toMoney(selectedTripCost.transport)} />
                  <Metric label="Food" value={toMoney(selectedTripCost.food)} />
                </div>
              </div>
            ) : (
              <p className="empty-state">Create a trip first to see the budget breakdown.</p>
            )}
          </Card>
        </div>

        <Card title="Recommended destinations" subtitle="Popular cities from your planning board.">
          <div className="card-grid">
            {cities.slice(0, 4).map((city) => (
              <article key={city.id} className="mini-card">
                <div className="mini-card-top">
                  <strong>{city.name}</strong>
                  <Pill>{city.country}</Pill>
                </div>
                <p>{city.description}</p>
                <div className="mini-meta">
                  <span>Cost index {city.costIndex}</span>
                  <span>Popularity {city.popularity}%</span>
                </div>
                <button className="secondary-btn" onClick={() => addCityToTrip(city)}>Add to trip</button>
              </article>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  function renderTrips() {
    return (
      <Card title="My Trips" subtitle="Filter, open, edit, or delete trips from here.">
        <div className="toolbar">
          <div className="segmented">
            {(['all', 'planning', 'upcoming', 'completed'] as const).map((item) => (
              <button key={item} className={searchStatus === item ? 'segment active' : 'segment'} onClick={() => setSearchStatus(item)}>
                {item}
              </button>
            ))}
          </div>
          <select value={planSort} onChange={(event) => setPlanSort(event.target.value as 'recent' | 'name')}>
            <option value="recent">Sort by recent</option>
            <option value="name">Sort by name</option>
          </select>
        </div>

        <div className="stack">
          {filteredTrips.map((trip) => (
            <article key={trip.id} className="trip-row">
              <img src={trip.coverPhoto} alt={trip.name} />
              <div className="trip-row-body">
                <div className="trip-row-top">
                  <div>
                    <h3>{trip.name}</h3>
                    <p>{trip.description}</p>
                  </div>
                  <div className="trip-row-meta">
                    <Pill tone={trip.visibility === 'public' ? 'good' : 'neutral'}>{trip.visibility}</Pill>
                    <Pill tone="accent">{trip.status}</Pill>
                  </div>
                </div>
                <div className="mini-meta">
                  <span>{formatDate(trip.startDate)} → {formatDate(trip.endDate)}</span>
                  <span>{trip.destinationCount} destinations</span>
                  <span>{tripDurationLabel(trip)}</span>
                </div>
                <div className="action-row">
                  <button className="secondary-btn" onClick={() => { setSelectedTripId(trip.id); setScreen('builder'); }}>Open</button>
                  <button className="secondary-btn" onClick={() => { setSelectedTripId(trip.id); setScreen('itinerary'); }}>View</button>
                  <button className="ghost-btn danger" onClick={() => removeTrip(trip.id)}>Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Card>
    );
  }

  function renderCreateTrip() {
    return (
      <Card title="Create Trip" subtitle="Name the trip, set dates, and add a description. Cover photo is optional.">
        <form className="form-grid" onSubmit={handleCreateTrip}>
          <label className="field">
            <span>Trip name</span>
            <input value={tripForm.name} onChange={(event) => setTripForm((current) => ({ ...current, name: event.target.value }))} placeholder="Japan Summer Loop" />
          </label>
          <label className="field">
            <span>Start date</span>
            <input type="date" value={tripForm.startDate} onChange={(event) => setTripForm((current) => ({ ...current, startDate: event.target.value }))} />
          </label>
          <label className="field">
            <span>End date</span>
            <input type="date" value={tripForm.endDate} onChange={(event) => setTripForm((current) => ({ ...current, endDate: event.target.value }))} />
          </label>
          <label className="field full">
            <span>Description</span>
            <textarea value={tripForm.description} onChange={(event) => setTripForm((current) => ({ ...current, description: event.target.value }))} placeholder="What kind of experience should this trip have?" rows={4} />
          </label>
          <label className="field full">
            <span>Cover photo URL</span>
            <input value={tripForm.coverPhoto} onChange={(event) => setTripForm((current) => ({ ...current, coverPhoto: event.target.value }))} placeholder="https://..." />
          </label>
          <button className="primary-btn" type="submit">Save trip</button>
        </form>
      </Card>
    );
  }

  function renderBuilder() {
    const stop = selectedTrip?.stops[0];
    return (
      <div className="grid-layout">
        <Card title="Itinerary Builder" subtitle="Add stops, re-order cities, and attach activities.">
          {selectedTrip ? (
            <div className="builder-top">
              <div>
                <h3>{selectedTrip.name}</h3>
                <p>{selectedTrip.description}</p>
              </div>
              <div className="builder-actions">
                <button className="secondary-btn" onClick={toggleVisibility}>{selectedTrip.visibility === 'public' ? 'Make private' : 'Make public'}</button>
                <button className="primary-btn" onClick={handleCopyLink}>Copy share link</button>
              </div>
            </div>
          ) : null}
        </Card>

        <div className="two-up">
          <Card title="Add stop" subtitle="Choose a city, dates, lodging, and budget.">
            <div className="form-grid single-column">
              <label className="field">
                <span>City</span>
                <select value={builderDraft.cityId} onChange={(event) => setBuilderDraft((current) => ({ ...current, cityId: event.target.value }))}>
                  <option value="">Select a city</option>
                  {cities.map((city) => (
                    <option key={city.id} value={city.id}>{city.name} · {city.country}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Start date</span>
                <input type="date" value={builderDraft.startDate} onChange={(event) => setBuilderDraft((current) => ({ ...current, startDate: event.target.value }))} />
              </label>
              <label className="field">
                <span>End date</span>
                <input type="date" value={builderDraft.endDate} onChange={(event) => setBuilderDraft((current) => ({ ...current, endDate: event.target.value }))} />
              </label>
              <label className="field">
                <span>Lodging</span>
                <input value={builderDraft.lodging} onChange={(event) => setBuilderDraft((current) => ({ ...current, lodging: event.target.value }))} placeholder="Hotel or rental" />
              </label>
              <label className="field">
                <span>Transport</span>
                <input value={builderDraft.transport} onChange={(event) => setBuilderDraft((current) => ({ ...current, transport: event.target.value }))} />
              </label>
              <label className="field">
                <span>Budget estimate</span>
                <input value={builderDraft.budget} onChange={(event) => setBuilderDraft((current) => ({ ...current, budget: event.target.value }))} inputMode="numeric" />
              </label>
              <button className="primary-btn" type="button" onClick={addStop}>Add stop</button>
            </div>
          </Card>

          <Card title="Trip stops" subtitle="Drag-style reordering is represented with up/down controls.">
            <div className="stack compact">
              {selectedTrip?.stops.map((currentStop, index) => (
                <article key={currentStop.id} className="stop-card">
                  <div className="trip-row-top">
                    <div>
                      <h3>{currentStop.cityName}</h3>
                      <p>{currentStop.country}</p>
                    </div>
                    <div className="trip-row-meta">
                      <button className="icon-btn" onClick={() => moveStop(currentStop.id, -1)}>↑</button>
                      <button className="icon-btn" onClick={() => moveStop(currentStop.id, 1)}>↓</button>
                    </div>
                  </div>
                  <div className="mini-meta">
                    <span>{formatDate(currentStop.startDate)} → {formatDate(currentStop.endDate)}</span>
                    <span>{currentStop.transport}</span>
                    <span>{toMoney(currentStop.budget)}</span>
                  </div>
                  <label className="field subtle">
                    <span>Lodging</span>
                    <input value={currentStop.lodging} onChange={(event) => updateStop(currentStop.id, { lodging: event.target.value })} />
                  </label>
                  <div className="chip-row">
                    {currentStop.activities.map((activity) => (
                      <Pill key={activity} tone="accent">{activity}</Pill>
                    ))}
                  </div>
                  <div className="stop-activity-picker">
                    <select defaultValue="" onChange={(event) => {
                      const activity = activities.find((item) => item.name === event.target.value);
                      if (activity) {
                        addActivityToStop(currentStop.id, activity);
                      }
                      event.currentTarget.value = '';
                    }}>
                      <option value="">Add activity</option>
                      {activities.filter((activity) => activity.city === currentStop.cityName || index === 0).map((activity) => (
                        <option key={activity.id} value={activity.name}>{activity.name}</option>
                      ))}
                    </select>
                  </div>
                </article>
              ))}
              {!selectedTrip?.stops.length ? <p className="empty-state">No stops yet. Add a city from the form above or use City Search.</p> : null}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  function renderItinerary() {
    return (
      <Card title="Itinerary View" subtitle="A structured day-by-day review of the selected trip.">
        {selectedTrip ? (
          <div className="timeline">
            {itineraryItems.map((item, index) => (
              <article key={item.id} className="timeline-row">
                <div className="timeline-badge">Day {index + 1}</div>
                <div className="timeline-card">
                  <div className="trip-row-top">
                    <div>
                      <h3>{item.city}</h3>
                      <p>{item.country}</p>
                    </div>
                    <Pill>{item.transport}</Pill>
                  </div>
                  <p>{item.activity}</p>
                  <div className="mini-meta">
                    <span>{formatDate(item.startDate)} → {formatDate(item.endDate)}</span>
                    <span>{item.lodging}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">Select or create a trip to see the itinerary.</p>
        )}
      </Card>
    );
  }

  function renderCitySearch() {
    return (
      <Card title="City Search" subtitle="Search by city, country, tag, or region and add directly to the selected trip.">
        <div className="toolbar">
          <input value={cityQuery} onChange={(event) => setCityQuery(event.target.value)} placeholder="Search cities" />
          <select value={cityRegion} onChange={(event) => setCityRegion(event.target.value)}>
            <option value="All">All regions</option>
            <option value="Asia">Asia</option>
            <option value="Europe">Europe</option>
            <option value="Middle East">Middle East</option>
          </select>
        </div>
        <div className="card-grid city-grid">
          {filteredCities.map((city) => (
            <article key={city.id} className="mini-card">
              <div className="mini-card-top">
                <strong>{city.name}</strong>
                <Pill>{city.region}</Pill>
              </div>
              <p>{city.description}</p>
              <div className="chip-row">
                {city.tags.map((tag) => <Pill key={tag}>{tag}</Pill>)}
              </div>
              <div className="mini-meta">
                <span>{city.country}</span>
                <span>Cost index {city.costIndex}</span>
              </div>
              <button className="secondary-btn" onClick={() => addCityToTrip(city)}>Add to trip</button>
            </article>
          ))}
        </div>
      </Card>
    );
  }

  function renderActivitySearch() {
    return (
      <Card title="Activity Search" subtitle="Browse activities by category or city, then attach them to the plan.">
        <div className="toolbar">
          <input value={activityQuery} onChange={(event) => setActivityQuery(event.target.value)} placeholder="Search activities" />
          <select value={activityFilter} onChange={(event) => setActivityFilter(event.target.value)}>
            <option value="All">All categories</option>
            <option value="Food">Food</option>
            <option value="Culture">Culture</option>
            <option value="Nature">Nature</option>
            <option value="Luxury">Luxury</option>
            <option value="City">City</option>
            <option value="Family">Family</option>
          </select>
        </div>
        <div className="stack">
          {filteredActivities.map((activity) => (
            <article key={activity.id} className="activity-row">
              <div className="activity-icon">{activity.image}</div>
              <div className="activity-copy">
                <div className="trip-row-top">
                  <div>
                    <h3>{activity.name}</h3>
                    <p>{activity.description}</p>
                  </div>
                  <Pill tone="accent">{toMoney(activity.cost)}</Pill>
                </div>
                <div className="mini-meta">
                  <span>{activity.city}</span>
                  <span>{activity.category}</span>
                  <span>{activity.duration}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Card>
    );
  }

  function renderBudget() {
    return (
      <Card title="Trip Budget" subtitle="Cost breakdown by stay, transport, food, and buffer.">
        {selectedTrip ? (() => {
          const breakdown = estimateTripCost(selectedTrip);
          const max = Math.max(breakdown.stay, breakdown.transport, breakdown.food, breakdown.buffer);
          return (
            <div className="budget-panel">
              <div className="budget-summary">
                <div className="budget-total">
                  <strong>{toMoney(breakdown.total)}</strong>
                  <span>Total estimate</span>
                </div>
                <div className="budget-legend">
                  <Metric label="Stay" value={toMoney(breakdown.stay)} />
                  <Metric label="Transport" value={toMoney(breakdown.transport)} />
                  <Metric label="Food" value={toMoney(breakdown.food)} />
                  <Metric label="Buffer" value={toMoney(breakdown.buffer)} />
                </div>
              </div>
              <div className="budget-bars">
                {Object.entries(breakdown).filter(([key]) => key !== 'total').map(([key, value]) => (
                  <div key={key} className="budget-bar-row">
                    <span>{key}</span>
                    <ProgressBar value={(value / max) * 100} />
                    <strong>{toMoney(value)}</strong>
                  </div>
                ))}
              </div>
            </div>
          );
        })() : <p className="empty-state">No trip selected.</p>}
      </Card>
    );
  }

  function renderPacking() {
    return (
      <Card title="Packing Checklist" subtitle="Add items, mark them as packed, and reset per trip.">
        <div className="toolbar">
          <input value={checklistDraft.label} onChange={(event) => setChecklistDraft((current) => ({ ...current, label: event.target.value }))} placeholder="Add checklist item" />
          <select value={checklistDraft.category} onChange={(event) => setChecklistDraft((current) => ({ ...current, category: event.target.value }))}>
            <option>General</option>
            <option>Clothing</option>
            <option>Documents</option>
            <option>Electronics</option>
          </select>
          <button className="primary-btn" onClick={addChecklistItem}>Add item</button>
            <button className="secondary-btn" onClick={resetChecklist}>Reset checklist</button>
        </div>
        <div className="stack compact">
          {selectedTrip?.checklist.map((item) => (
            <label key={item.id} className={`check-row ${item.packed ? 'packed' : ''}`}>
              <input type="checkbox" checked={item.packed} onChange={() => togglePack(item.id)} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.category}</small>
              </span>
              <Pill tone={item.packed ? 'good' : 'warning'}>{item.packed ? 'Packed' : 'Pending'}</Pill>
            </label>
          ))}
          {!selectedTrip?.checklist.length ? <p className="empty-state">No checklist items yet.</p> : null}
        </div>
      </Card>
    );
  }

  function renderCommunity() {
    return (
      <Card title="Community" subtitle="Public itinerary cards that others can browse or copy.">
        <div className="stack">
          {communityPosts.map((post) => (
            <article key={post.id} className="community-card">
              <div className="trip-row-top">
                <div>
                  <h3>{post.title}</h3>
                  <p>{post.summary}</p>
                </div>
                <Pill tone="accent">{post.city}</Pill>
              </div>
              <div className="mini-meta">
                <span>By {post.author}</span>
                <span>{post.likes} likes</span>
                <span>{post.comments} comments</span>
              </div>
              <div className="action-row">
                <button className="secondary-btn" onClick={() => setTripFromCommunity(post.tripId)}>Open trip</button>
                <button className="ghost-btn" onClick={() => triggerToast('Shared to your feed.')} >Reshare</button>
              </div>
            </article>
          ))}
        </div>
      </Card>
    );
  }

  function renderNotes() {
    return (
      <Card title="Trip Notes / Journal" subtitle="Write reminders tied to a trip or a specific day.">
        <div className="stack">
          <div className="toolbar">
            <input value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Write a note or reminder" />
            <button className="primary-btn" onClick={addNote}>Save note</button>
          </div>
          {selectedTrip?.notes.map((note) => (
            <article key={note.id} className="note-card">
              <div>
                <p>{note.body}</p>
                <small>{formatDate(note.createdAt)}</small>
              </div>
              <div className="action-row">
                <button className="secondary-btn" onClick={() => editNote(note)}>Edit</button>
                <button className="ghost-btn danger" onClick={() => deleteNote(note.id)}>Delete</button>
              </div>
            </article>
          ))}
          {!selectedTrip?.notes.length ? <p className="empty-state">No notes saved yet.</p> : null}
        </div>
      </Card>
    );
  }

  function renderProfile() {
    return (
      <Card title="Profile / Settings" subtitle="Update personal details, language, and travel style.">
        <div className="profile-layout">
          <div className="profile-badge">{profile.avatarInitials}</div>
          <div className="form-grid single-column">
            <label className="field">
              <span>Name</span>
              <input value={profile.name} onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))} />
            </label>
            <label className="field">
              <span>Email</span>
              <input value={profile.email} onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))} />
            </label>
            <label className="field">
              <span>Language</span>
              <input value={profile.language} onChange={(event) => setProfile((current) => ({ ...current, language: event.target.value }))} />
            </label>
            <label className="field">
              <span>Travel style</span>
              <input value={profile.preferredStyle} onChange={(event) => setProfile((current) => ({ ...current, preferredStyle: event.target.value }))} />
            </label>
            <button className="secondary-btn" onClick={() => triggerToast('Profile saved locally.')}>Save profile</button>
            <button className="ghost-btn danger" onClick={clearAccount}>Delete account</button>
            <button className="ghost-btn danger" onClick={() => {
              setIsAuthed(false);
              setScreen('dashboard');
              triggerToast('Logged out.');
            }}>Logout</button>
          </div>
        </div>
      </Card>
    );
  }

  function renderAnalytics() {
    const popularCities = uniqueCitiesInTrips(trips).slice(0, 5);
    const maxBudget = Math.max(...trips.map((trip) => estimateTripCost(trip).total), 1);
    return (
      <Card title="Admin / Analytics Dashboard" subtitle="Operational snapshot for all trips, cities, and engagement.">
        <div className="analytics-grid">
          <Metric label="Trips created" value={String(adminStats.trips)} />
          <Metric label="Public trips" value={String(adminStats.publicTrips)} />
          <Metric label="Unique cities" value={String(adminStats.uniqueCities)} />
          <Metric label="Avg. budget" value={toMoney(adminStats.averageBudget)} />
          <Metric label="Pack completion" value={`${adminStats.packedRate}%`} />
          <Metric label="Top city" value={adminStats.topCity} />
        </div>
        <div className="two-up analytics-panels">
          <Card title="Popular cities" subtitle="Derived from current trip data.">
            <div className="stack compact">
              {popularCities.map((city) => <Pill key={city}>{city}</Pill>)}
            </div>
          </Card>
          <Card title="Budget spread" subtitle="Relative trip budgets across the current dataset.">
            <div className="stack compact">
              {trips.map((trip) => {
                const total = estimateTripCost(trip).total;
                return (
                  <div key={trip.id} className="budget-bar-row">
                    <span>{trip.name}</span>
                    <ProgressBar value={(total / maxBudget) * 100} />
                    <strong>{toMoney(total)}</strong>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </Card>
    );
  }

  function renderPublic() {
    const trip = publicTrip;
    if (!trip) {
      return (
        <Card title="Public itinerary" subtitle="No public trip is available right now.">
          <p className="empty-state">Mark a trip as public from the builder to generate a sharable view.</p>
        </Card>
      );
    }

    return (
      <Card title="Shared / Public Itinerary" subtitle="Read-only travel plan with public URL and trip summary.">
        <div className="public-hero">
          <img src={trip.coverPhoto} alt={trip.name} />
          <div>
            <h3>{trip.name}</h3>
            <p>{trip.description}</p>
            <div className="mini-meta">
              <span>{tripDurationLabel(trip)}</span>
              <span>{trip.destinationCount} destinations</span>
              <span>{publicTripUrl(trip)}</span>
            </div>
            <div className="action-row">
              <button className="primary-btn" onClick={() => setPublicSlug(trip.shareSlug)}>Load this public trip</button>
              <button className="secondary-btn" onClick={handleCopyLink}>Copy URL</button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  function renderActiveScreen() {
    switch (screen) {
      case 'dashboard':
        return renderDashboard();
      case 'my-trips':
        return renderTrips();
      case 'create-trip':
        return renderCreateTrip();
      case 'builder':
        return renderBuilder();
      case 'itinerary':
        return renderItinerary();
      case 'city-search':
        return renderCitySearch();
      case 'activity-search':
        return renderActivitySearch();
      case 'budget':
        return renderBudget();
      case 'packing':
        return renderPacking();
      case 'community':
        return renderCommunity();
      case 'notes':
        return renderNotes();
      case 'profile':
        return renderProfile();
      case 'analytics':
        return renderAnalytics();
      case 'public':
        return renderPublic();
      default:
        return renderDashboard();
    }
  }

  if (!isAuthed) {
    return renderAuthScreen();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <img src="/traveloop logo.png" alt="Traveloop" className="logo-image" />
          <div>
            <strong>Traveloop</strong>
            <p>{profile.name}</p>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => (
            <button key={item.id} className={screen === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setScreen(item.id)}>
              <span>{item.label}</span>
              <small>{item.hint}</small>
            </button>
          ))}
        </nav>
      </aside>

      <main className="content-area">
        <header className="topbar">
          <div className="topbar-brand">
            <img src="/traveloop logo.png" alt="Traveloop" className="logo-header" />
            <div>
              <p className="eyebrow">Traveloop</p>
              <h1>{navItems.find((item) => item.id === screen)?.label ?? 'Dashboard'}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            <Pill tone={firebaseReady ? 'good' : 'warning'}>{syncStatus}</Pill>
            <select value={selectedTripId} onChange={(event) => setSelectedTripId(event.target.value)}>
              {trips.map((trip) => (
                <option key={trip.id} value={trip.id}>{trip.name}</option>
              ))}
            </select>
            <button className="ghost-btn" onClick={() => setScreen('public')}>Public view</button>
          </div>
        </header>

        {toast ? <div className="toast">{toast}</div> : null}
        {renderActiveScreen()}
      </main>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default App;
