import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const DEFAULT_LOT_ID = '1950cfa7-a98b-4145-a3d2-f6a05a634e73';

const useStore = create(
  persist(
    (set, get) => ({
      // ─── Auth ────────────────────────────────────────────────────────────────
      token: null,
      user: null,
      setAuth: (token, user) => set({ token, user }),
      logout: () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        set({ token: null, user: null });
      },
      isAdmin: () => get().user?.role === 'admin',

      // ─── Lots ────────────────────────────────────────────────────────────────
      lots: [],
      selectedLotId: DEFAULT_LOT_ID,
      setLots: (lots) => set({ lots }),
      setSelectedLotId: (id) => set({ selectedLotId: id }),
      selectedLot: () => get().lots.find((l) => l.id === get().selectedLotId) || null,

      // ─── Slots ───────────────────────────────────────────────────────────────
      slots: [],
      setSlots: (slots) => set({ slots }),
      totalSlots: () => get().slots.length,
      occupiedCount: () => get().slots.filter((s) => s.is_occupied).length,
      availableCount: () => get().slots.filter((s) => !s.is_occupied).length,
      occupancyPercent: () => {
        const total = get().slots.length;
        if (!total) return 0;
        return Math.round((get().occupiedCount() / total) * 100);
      },

      // ─── WebSocket live updates ───────────────────────────────────────────────
      wsStatus: 'disconnected',
      setWsStatus: (status) => set({ wsStatus: status }),
      applyWsUpdate: (data) => {
        const now = Date.now();
        if (data.type === 'occupancy_update') {
          const updatedMap = {};
          data.slots.forEach((s) => { updatedMap[s.slot_number] = s.is_occupied; });
          set((state) => {
            const current = state.slots;
            // If store has no slots yet, bootstrap from WS data
            if (current.length === 0) {
              return {
                slots: data.slots.map((s) => ({
                  id: `ws-${s.slot_number}`,
                  slot_number: s.slot_number,
                  is_occupied: s.is_occupied,
                  lot_id: data.lot_id,
                  x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, x4: 0, y4: 0,
                })),
                slotsUpdatedAt: now,
              };
            }
            return {
              slots: current.map((s) =>
                updatedMap[s.slot_number] !== undefined
                  ? { ...s, is_occupied: updatedMap[s.slot_number] }
                  : s
              ),
              slotsUpdatedAt: now,
            };
          });
        } else if (data.type === 'initial_status') {
          set((state) => {
            const current = state.slots;
            // Bootstrap from initial_status if store is empty
            if (current.length === 0 && data.slots?.length) {
              return {
                slots: data.slots.map((s) => ({
                  id: `ws-${s.slot_number}`,
                  slot_number: s.slot_number,
                  is_occupied: s.is_occupied,
                  lot_id: data.lot_id,
                  x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, x4: 0, y4: 0,
                })),
                slotsUpdatedAt: now,
              };
            }
            return {
              slots: current.map((s) => {
                const found = data.slots?.find((ws) => ws.slot_number === s.slot_number);
                return found ? { ...s, is_occupied: found.is_occupied } : s;
              }),
              slotsUpdatedAt: now,
            };
          });
        }
      },
      slotsUpdatedAt: 0,

      // ─── Navigation ──────────────────────────────────────────────────────────
      route: null,
      selectedSlotForNav: null,
      setRoute: (route) => set({ route }),
      setSelectedSlotForNav: (slot) => set({ selectedSlotForNav: slot }),
      clearRoute: () => set({ route: null, selectedSlotForNav: null }),

      // ─── Occupancy History ───────────────────────────────────────────────────
      occupancyHistory: [],
      setOccupancyHistory: (history) => set({ occupancyHistory: history }),

      // ─── Admin Camera State (persisted across navigation) ────────────────────
      adminCamState: {
        sourceType:     'stream',
        activeUrl:      'http://localhost:8080/video_feed',
        activeLabel:    'MJPEG Stream · localhost:8080/video_feed',
        activeVideo:    null,
        streamUrl:      'http://localhost:8080/video_feed',
        rtspUrl:        '',
        serverVideoUrl: null,   // persistent: e.g. http://localhost:8000/api/videos/parking_video_fixed3.mp4
        serverVideoName: null,  // filename of the currently loaded server video
      },
      setAdminCamState: (patch) =>
        set((s) => ({ adminCamState: { ...s.adminCamState, ...patch } })),

      // ─── UI State ────────────────────────────────────────────────────────────
      sidebarOpen: false,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      notification: null,
      notify: (msg, type = 'info') => {
        set({ notification: { msg, type, id: Date.now() } });
        setTimeout(() => set({ notification: null }), 4000);
      },
    }),
    {
      name: 'apms-storage',
      version: 3,   // bump to migrate old shape (adds serverVideoUrl / serverVideoName)
      migrate: (persisted, version) => {
        if (version < 3) {
          // patch old adminCamState shape to add new fields
          if (persisted.adminCamState) {
            persisted.adminCamState.serverVideoUrl  = null;
            persisted.adminCamState.serverVideoName = null;
          }
        }
        return persisted;
      },
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        selectedLotId: state.selectedLotId,
        adminCamState: state.adminCamState,
      }),
    }
  )
);

export default useStore;
