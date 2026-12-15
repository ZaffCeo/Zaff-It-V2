/**
 * The rider's live map — now a thin rider-shaped wrapper around ZAFFMAP.
 *
 * This used to own the Leaflet page and the tile constant. Both moved to
 * `@/features/map` when the founder asked for a map with ZAFF identity that can
 * also be self-hosted for Makrana–Borawar (see `docs/ZAFFMAP.md`): one map, one
 * page builder, one tile switch, and the customer tracking screen can use the
 * same component without copying the hardening.
 *
 * What stays here is what is rider-specific: the prop names the task feed already
 * passes, and the lazy chunk the rider screen already relies on.
 */
import React from 'react';

import { ZaffMap, type ZaffMapProps } from '@/features/map/ZaffMap';

export type LiveRouteMapProps = ZaffMapProps;

export const LiveRouteMap: React.FC<LiveRouteMapProps> = (props) => <ZaffMap {...props} />;

export default LiveRouteMap;
