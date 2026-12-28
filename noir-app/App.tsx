import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, AppState, FlatList, Pressable, Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
// @ts-ignore - plain JS core, node test bhi yahi chalata hai
import {
  MAX_MEMBERS, canJoin, checkPin, decryptFrom, encryptFor, hashInviteCode,
  isInviteCodeFormat, makeIdentity, makeInviteCode, makePinRecord,
} from './src/core';
// @ts-ignore
import { serverMode } from './src/supabase';

const GOLD = '#C9A96E';
const BG = '#07090F';
const CARD = '#11141D';
const TEXT = '#F3EFE6';
const MUTED = '#9A958A';

type Msg = { id: string; from: 'me' | 'dost'; nonce: string; ciphertext: string; at: number };

async function load(key: string) {
  const v = await AsyncStorage.getItem(key);
  return v ? JSON.parse(v) : null;
}
async function save(key: string, value: any) {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

function MoonLock({ open, shake }: { open: boolean; shake: Animated.Value }) {
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1600, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 1600, useNativeDriver: true }),
    ])).start();
  }, [glow]);
  return (
    <Animated.View style={[styles.lockWrap, { transform: [{ translateX: shake }] }]}>
      <Animated.View style={[styles.glow, {
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.55] }),
        transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }],
      }]} />
      <View style={styles.moon} />
      <View style={styles.moonCut} />
      <View style={[styles.shackle, open && styles.shackleOpen]} />
      <View style={styles.lockBody}>
        <View style={styles.keyhole} />
      </View>
    </Animated.View>
  );
}

function PinPad({ onDigit, onDelete }: { onDigit: (d: string) => void; onDelete: () => void }) {
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', '⌫']];
  return (
    <View style={styles.pad}>
      {rows.map((row, i) => (
        <View key={i} style={styles.padRow}>
          {row.map((d) => (
            <Pressable
              key={d || 'blank'}
              disabled={!d}
              onPress={() => (d === '⌫' ? onDelete() : onDigit(d))}
              style={({ pressed }) => [styles.padBtn, pressed && styles.padBtnPressed, !d && styles.padBtnBlank]}
            >
              <Text style={styles.padText}>{d}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [pinRecord, setPinRecord] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [identity, setIdentity] = useState<any>(null);
  const [dost, setDost] = useState<any>(null);
  const [locked, setLocked] = useState(true);
  const [pin, setPin] = useState('');
  const [pinStage, setPinStage] = useState<'set' | 'confirm' | 'unlock'>('unlock');
  const [firstPin, setFirstPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [lockOpen, setLockOpen] = useState(false);
  const [screen, setScreen] = useState<'home' | 'chat' | 'invite'>('home');
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [myCode, setMyCode] = useState('');
  const [memberCount, setMemberCount] = useState(1);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    (async () => {
      const [rec, prof, idn, dst, msgs, count] = await Promise.all([
        load('noir.pin'), load('noir.profile'), load('noir.identity'),
        load('noir.demodost'), load('noir.messages'), load('noir.memberCount'),
      ]);
      setPinRecord(rec);
      setPinStage(rec ? 'unlock' : 'set');
      setProfile(prof);
      setIdentity(idn);
      setDost(dst);
      setMessages(msgs || []);
      setMemberCount(count || 1);
      setReady(true);
    })();
  }, []);

  // App peeche jaye to taala phir band — dobara kholne par PIN maangega
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') { setLocked(true); setPin(''); setLockOpen(false); }
    });
    return () => sub.remove();
  }, []);

  function doShake() {
    Animated.sequence([
      Animated.timing(shake, { toValue: -12, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 12, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -8, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }

  async function ensureIdentity() {
    if (!identity) {
      const idn = makeIdentity();
      await save('noir.identity', idn);
      setIdentity(idn);
    }
    if (!dost) {
      const dst = makeIdentity(); // demo dost — server judne par asal member aayenge
      await save('noir.demodost', dst);
      setDost(dst);
    }
  }

  async function onPinComplete(value: string) {
    if (pinStage === 'set') {
      setFirstPin(value); setPin(''); setPinStage('confirm'); setPinError('');
      return;
    }
    if (pinStage === 'confirm') {
      if (value !== firstPin) {
        doShake(); setPin(''); setPinStage('set'); setPinError('PIN mila nahi — dobara banao');
        return;
      }
      const rec = makePinRecord(value);
      await save('noir.pin', rec);
      setPinRecord(rec); setPin('');
      setLockOpen(true);
      setTimeout(() => { setLocked(false); setPinStage('unlock'); }, 650);
      return;
    }
    if (checkPin(value, pinRecord)) {
      setPinError(''); setLockOpen(true);
      setTimeout(() => { setLocked(false); setPin(''); }, 650);
    } else {
      doShake(); setPin(''); setPinError('Galat PIN — taala band raha');
    }
  }

  function onDigit(d: string) {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) onPinComplete(next);
  }

  async function becomeOwner() {
    await ensureIdentity();
    const prof = { name: name.trim() || 'Malik', owner: true };
    await save('noir.profile', prof);
    await save('noir.memberCount', 1);
    setProfile(prof); setMemberCount(1);
  }

  async function joinWithCode() {
    const code = joinCode.trim().toUpperCase();
    if (!isInviteCodeFormat(code)) { setJoinError('Code ka roop galat hai — NOIR-XXXX-XXXX jaisa hona chahiye'); return; }
    if (!canJoin(memberCount)) { setJoinError('Circle bhar gaya — sirf 10 log'); return; }
    const hashes: string[] = (await load('noir.inviteHashes')) || [];
    if (!serverMode && hashes.length && !hashes.includes(hashInviteCode(code))) {
      setJoinError('Ye code is circle ka nahi hai');
      return;
    }
    await ensureIdentity();
    const prof = { name: name.trim() || 'Dost', owner: false };
    await save('noir.profile', prof);
    setProfile(prof);
    setJoinError('');
  }

  async function createInvite() {
    if (!profile?.owner) return;
    const code = makeInviteCode();
    const hashes: string[] = (await load('noir.inviteHashes')) || [];
    hashes.push(hashInviteCode(code));
    await save('noir.inviteHashes', hashes);
    setMyCode(code);
  }

  async function sendMessage() {
    const text = draft.trim();
    if (!text || !identity || !dost) return;
    setDraft('');
    const box = encryptFor(identity.privateKey, dost.publicKey, text);
    const mine: Msg = { id: String(Date.now()), from: 'me', ...box, at: Date.now() };
    let next = [...messages, mine];
    setMessages(next);
    await save('noir.messages', next);
    if (!serverMode) {
      // Demo dost ka jawab bhi band taale mein aata hai
      setTimeout(async () => {
        const reply = encryptFor(dost.privateKey, identity.publicKey,
          'Mil gaya. Ye jawab bhi band taale mein aaya hai — server ise padh nahi sakta.');
        next = [...next, { id: String(Date.now() + 1), from: 'dost', ...reply, at: Date.now() }];
        setMessages(next);
        await save('noir.messages', next);
      }, 900);
    }
  }

  function plainText(m: Msg) {
    try {
      return decryptFrom(identity.privateKey, dost.publicKey, m);
    } catch {
      return '🔒 khul nahi paya';
    }
  }

  if (!ready) {
    return <View style={styles.root}><StatusBar style="light" /><Text style={styles.muted}>NOIR khul raha hai…</Text></View>;
  }

  if (locked) {
    return (
      <View style={styles.root}>
        <StatusBar style="light" />
        <MoonLock open={lockOpen} shake={shake} />
        <Text style={styles.brand}>NOIR</Text>
        <Text style={styles.muted}>
          {pinStage === 'set' ? 'Apna 4 number ka PIN banao'
            : pinStage === 'confirm' ? 'Wahi PIN dobara daalo'
            : 'PIN daalo — bina iske kuchh nahi khulega'}
        </Text>
        <View style={styles.dots}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.dot, pin.length > i && styles.dotFull]} />
          ))}
        </View>
        {!!pinError && <Text style={styles.error}>{pinError}</Text>}
        <PinPad onDigit={onDigit} onDelete={() => setPin(pin.slice(0, -1))} />
        <Text style={styles.foot}>Sirf 10 log · invite code · band taala message</Text>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.root}>
        <StatusBar style="light" />
        <Text style={styles.brand}>NOIR</Text>
        <Text style={styles.muted}>Apna naam likho</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Naam" placeholderTextColor={MUTED} style={styles.input} />
        <Pressable style={styles.goldBtn} onPress={becomeOwner}>
          <Text style={styles.goldBtnText}>Main malik hun — circle banao</Text>
        </Pressable>
        <Text style={[styles.muted, { marginTop: 26 }]}>Invite code mila hai?</Text>
        <TextInput
          value={joinCode} onChangeText={setJoinCode} placeholder="NOIR-XXXX-XXXX"
          placeholderTextColor={MUTED} autoCapitalize="characters" style={styles.input}
        />
        {!!joinError && <Text style={styles.error}>{joinError}</Text>}
        <Pressable style={styles.darkBtn} onPress={joinWithCode}>
          <Text style={styles.darkBtnText}>Code daal kar jud jao</Text>
        </Pressable>
        {!serverMode && <Text style={styles.foot}>Demo mode: server judne par code ki asal jaanch server par hogi</Text>}
      </View>
    );
  }

  if (screen === 'invite') {
    return (
      <View style={[styles.root, styles.page]}>
        <StatusBar style="light" />
        <Pressable onPress={() => setScreen('home')}><Text style={styles.back}>‹ Wapas</Text></Pressable>
        <Text style={styles.title}>Invite code</Text>
        <Text style={styles.muted}>{MAX_MEMBERS} mein se {memberCount} jude · sirf malik code bana sakta hai</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${(memberCount / MAX_MEMBERS) * 100}%` }]} /></View>
        {profile.owner ? (
          <>
            <Pressable style={styles.goldBtn} onPress={createInvite}>
              <Text style={styles.goldBtnText}>+ Naya invite code banao</Text>
            </Pressable>
            {!!myCode && (
              <>
                <Text style={styles.code}>{myCode}</Text>
                <Pressable style={styles.darkBtn} onPress={() => Share.share({ message: `NOIR mein judne ka mera invite code: ${myCode}` })}>
                  <Text style={styles.darkBtnText}>Code bhejo</Text>
                </Pressable>
                <Text style={styles.foot}>Ek code se ek hi aadmi judega. 10 poore hote hi darwaza band.</Text>
              </>
            )}
          </>
        ) : (
          <Text style={styles.muted}>Invite code sirf malik bana sakta hai.</Text>
        )}
      </View>
    );
  }

  if (screen === 'chat') {
    return (
      <View style={[styles.root, styles.page]}>
        <StatusBar style="light" />
        <Pressable onPress={() => setScreen('home')}><Text style={styles.back}>‹ Wapas</Text></Pressable>
        <Text style={styles.title}>NOIR Circle</Text>
        <Text style={styles.muted}>🔒 band taale mein · server padh nahi sakta{serverMode ? '' : ' · demo dost'}</Text>
        <FlatList
          style={{ flex: 1, width: '100%', marginTop: 14 }}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.from === 'me' ? styles.bubbleMe : styles.bubbleDost]}>
              <Text style={item.from === 'me' ? styles.bubbleMeText : styles.bubbleDostText}>{plainText(item)}</Text>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.muted}>Pehla message bhejo — band taale mein jayega.</Text>}
        />
        <View style={styles.sendRow}>
          <TextInput
            value={draft} onChangeText={setDraft} placeholder="Message likho…"
            placeholderTextColor={MUTED} style={[styles.input, { flex: 1, marginVertical: 0 }]}
            onSubmitEditing={sendMessage}
          />
          <Pressable style={styles.sendBtn} onPress={sendMessage}><Text style={styles.sendText}>↑</Text></Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, styles.page]}>
      <StatusBar style="light" />
      <Text style={styles.brand}>NOIR</Text>
      <Text style={styles.muted}>{profile.name}{profile.owner ? ' · malik' : ''} · {MAX_MEMBERS} mein se {memberCount} jude</Text>
      <Pressable style={styles.chatCard} onPress={() => setScreen('chat')}>
        <View style={styles.avatar}><Text style={styles.avatarText}>N</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.chatName}>NOIR Circle</Text>
          <Text style={styles.muted}>{messages.length ? 'Band taale wale message' : 'Pehla message bhejo'}</Text>
        </View>
        <Text style={styles.muted}>🔒</Text>
      </Pressable>
      {profile.owner && (
        <Pressable style={styles.goldBtn} onPress={() => setScreen('invite')}>
          <Text style={styles.goldBtnText}>+ Invite code banao (sirf aapke liye)</Text>
        </Pressable>
      )}
      <Pressable style={styles.darkBtn} onPress={() => { setLocked(true); setLockOpen(false); }}>
        <Text style={styles.darkBtnText}>Taala band karo</Text>
      </Pressable>
      {!serverMode && <Text style={styles.foot}>Demo mode — server (Supabase) judte hi asal 10 log judenge</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center', padding: 24 },
  page: { justifyContent: 'flex-start', paddingTop: 56 },
  brand: { color: TEXT, fontSize: 40, letterSpacing: 10, fontWeight: '700', marginTop: 10 },
  title: { color: TEXT, fontSize: 26, fontWeight: '700', marginTop: 8 },
  muted: { color: MUTED, fontSize: 15, textAlign: 'center', marginTop: 8 },
  error: { color: '#E57373', fontSize: 15, marginTop: 10, textAlign: 'center' },
  foot: { color: MUTED, fontSize: 12, marginTop: 22, textAlign: 'center' },
  back: { color: GOLD, fontSize: 17, alignSelf: 'flex-start' },
  lockWrap: { width: 130, height: 130, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: GOLD },
  moon: { position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: GOLD, left: 14, top: 8 },
  moonCut: { position: 'absolute', width: 74, height: 74, borderRadius: 37, backgroundColor: BG, left: 40, top: 2 },
  shackle: {
    position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 6,
    borderColor: GOLD, borderBottomColor: 'transparent', bottom: 44, right: 18,
  },
  shackleOpen: { transform: [{ rotate: '-32deg' }, { translateX: -8 }] },
  lockBody: {
    position: 'absolute', width: 46, height: 38, borderRadius: 10, backgroundColor: GOLD,
    bottom: 14, right: 12, alignItems: 'center', justifyContent: 'center',
  },
  keyhole: { width: 9, height: 14, borderRadius: 5, backgroundColor: BG },
  dots: { flexDirection: 'row', gap: 16, marginTop: 24 },
  dot: { width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: GOLD },
  dotFull: { backgroundColor: GOLD },
  pad: { marginTop: 26 },
  padRow: { flexDirection: 'row', gap: 22, marginBottom: 16 },
  padBtn: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: CARD,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#232838',
  },
  padBtnPressed: { backgroundColor: GOLD },
  padBtnBlank: { backgroundColor: 'transparent', borderColor: 'transparent' },
  padText: { color: TEXT, fontSize: 27, fontWeight: '600' },
  input: {
    width: '100%', maxWidth: 380, backgroundColor: CARD, color: TEXT, fontSize: 17,
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginVertical: 12,
    borderWidth: 1, borderColor: '#232838',
  },
  goldBtn: { backgroundColor: GOLD, borderRadius: 16, paddingVertical: 15, paddingHorizontal: 22, marginTop: 14, width: '100%', maxWidth: 380, alignItems: 'center' },
  goldBtnText: { color: '#14100A', fontSize: 16, fontWeight: '700' },
  darkBtn: { backgroundColor: CARD, borderRadius: 16, paddingVertical: 15, paddingHorizontal: 22, marginTop: 12, width: '100%', maxWidth: 380, alignItems: 'center', borderWidth: 1, borderColor: '#232838' },
  darkBtnText: { color: TEXT, fontSize: 16, fontWeight: '600' },
  bar: { width: '100%', maxWidth: 380, height: 8, borderRadius: 4, backgroundColor: CARD, marginVertical: 18, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: GOLD },
  code: { color: GOLD, fontSize: 30, letterSpacing: 3, fontWeight: '800', marginTop: 24 },
  chatCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, width: '100%', maxWidth: 430,
    backgroundColor: CARD, borderRadius: 18, padding: 16, marginTop: 26,
    borderWidth: 1, borderColor: '#232838',
  },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#14100A', fontSize: 23, fontWeight: '800' },
  chatName: { color: TEXT, fontSize: 18, fontWeight: '700' },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 15, paddingVertical: 11, marginBottom: 10 },
  bubbleMe: { backgroundColor: GOLD, alignSelf: 'flex-end', borderBottomRightRadius: 5 },
  bubbleDost: { backgroundColor: CARD, alignSelf: 'flex-start', borderBottomLeftRadius: 5 },
  bubbleMeText: { color: '#14100A', fontSize: 16 },
  bubbleDostText: { color: TEXT, fontSize: 16 },
  sendRow: { flexDirection: 'row', gap: 10, width: '100%', maxWidth: 430, alignItems: 'center', paddingBottom: 8 },
  sendBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#14100A', fontSize: 24, fontWeight: '800' },
});
