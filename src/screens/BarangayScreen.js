import React, { useState, useEffect, useContext } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  SafeAreaView, StatusBar, Dimensions, ActivityIndicator,
  Modal, TextInput, Alert, Image
} from 'react-native';
import { signOut } from 'firebase/auth';
import { auth, db, storage } from '../../firebase';
import { collection, getDocs, addDoc, updateDoc, doc, onSnapshot, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { PieChart, LineChart } from 'react-native-chart-kit';
import { AuthContext } from '../../AuthProvider';
import * as ImagePicker from 'expo-image-picker';

const SCREEN_WIDTH = Dimensions.get('window').width;
const THEME = '#27ae60';
const THEME_DARK = '#1a5c38';
const CATEGORY_COLORS = {
  'Eco Trail': '#4CAF50', 'Barangay': '#2196F3', 'City': '#FF9800',
  'Food': '#e74c3c', 'Transport': '#9b59b6', 'Utilities': '#1abc9c',
  'Entertainment': '#f39c12', 'Other': '#95a5a6',
};
const getCategoryColor = (cat) => CATEGORY_COLORS[cat] || '#95a5a6';
const formatNumber = (num) => (num || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const SECTIONS = [
  { key: 'dashboard', icon: '📊', label: 'Dashboard' },
  { key: 'budgets',   icon: '💰', label: 'Budgets' },
  { key: 'expenses',  icon: '📋', label: 'Expenses' },
  { key: 'report',    icon: '📈', label: 'Report' },
];

const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Utilities', 'Entertainment', 'Other'];

export default function BarangayScreen() {
  const { user } = useContext(AuthContext);
  const [section, setSection]         = useState('dashboard');
  const [budgets, setBudgets]         = useState([]);
  const [expenses, setExpenses]       = useState([]);
  const [loading, setLoading]         = useState(true);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [newExpense, setNewExpense]   = useState({
    amount: '', description: '',
    date: new Date().toISOString().split('T')[0], receiptImage: null
  });

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) fetchAll();
    });
    return unsubscribe;
  }, []);

  // Real-time listener for budgets
  useEffect(() => {
    setLoading(true);
    const unsubscribe = onSnapshot(collection(db, 'budgets'), (snapshot) => {
      const bList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      bList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setBudgets(bList);
      setLoading(false);
      console.log('📊 Barangay: Real-time budgets update');
    }, (error) => {
      console.error('Barangay budgets listener error:', error);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  // Real-time listener for expenses
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'expenses'), (snapshot) => {
      const eList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      eList.sort((a, b) => new Date(b.date) - new Date(a.date));
      setExpenses(eList);
      console.log('💰 Barangay: Real-time expenses update');
    }, (error) => {
      console.error('Barangay expenses listener error:', error);
    });

    return unsubscribe;
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [bSnap, eSnap] = await Promise.all([
        getDocs(collection(db, 'budgets')),
        getDocs(collection(db, 'expenses')),
      ]);
      const bList = bSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const eList = eSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      bList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      eList.sort((a, b) => new Date(b.date) - new Date(a.date));
      setBudgets(bList);
      setExpenses(eList);
    } catch (e) { console.error('BarangayScreen fetch error:', e); }
    setLoading(false);
  };

  const uploadImage = async (uri) => {
    const response = await fetch(uri);
    const blob = await response.blob();
    const storageRef = ref(storage, `receipts/barangay_${Date.now()}.jpg`);
    await uploadBytes(storageRef, blob);
    return await getDownloadURL(storageRef);
  };

  const handleAddExpense = async () => {
    if (!newExpense.amount || !newExpense.description) {
      Alert.alert('Error', 'Please fill in all required fields');
      return;
    }
    const amount = parseInt(newExpense.amount) || 0;
    try {
      let receiptUrl = null;
      if (newExpense.receiptImage) receiptUrl = await uploadImage(newExpense.receiptImage);

      const expenseData = {
        userId: user?.uid, category: 'Barangay', amount,
        description: newExpense.description, receiptUrl,
        date: newExpense.date, source: 'barangay',
        createdAt: new Date().toISOString()
      };
      const docRef = await addDoc(collection(db, 'expenses'), expenseData);

      // Deduct from Barangay budget
      const barangayBudget = budgets.find(b => b.category === 'Barangay');
      if (barangayBudget) {
        await updateDoc(doc(db, 'budgets', barangayBudget.id), {
          spent: (barangayBudget.spent || 0) + amount
        });
      }

      setShowAddExpense(false);
      setNewExpense({ amount: '', description: '', date: new Date().toISOString().split('T')[0], receiptImage: null });
      // No need to call fetchAll() - real-time listeners will update automatically
      Alert.alert('Success', `₱${formatNumber(amount)} expense added and deducted from Barangay budget`);
    } catch (error) {
      Alert.alert('Error', 'Failed to add expense: ' + error.message);
    }
  };

  const handleDeleteExpense = async (expenseId, expenseData) => {
    Alert.alert(
      'Delete Expense',
      `Are you sure you want to delete this ₱${formatNumber(expenseData.amount)} expense?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              console.log('Deleting expense:', expenseId);
              await deleteDoc(doc(db, 'expenses', expenseId));
              
              // Add back to Barangay budget (refund the spent amount)
              const barangayBudget = budgets.find(b => b.category === 'Barangay');
              if (barangayBudget) {
                await updateDoc(doc(db, 'budgets', barangayBudget.id), {
                  spent: Math.max(0, (barangayBudget.spent || 0) - expenseData.amount)
                });
              }
              
              Alert.alert('Success', 'Expense deleted and budget updated');
            } catch (error) {
              console.error('Delete expense error:', error);
              Alert.alert('Error', `Failed to delete: ${error.message}`);
            }
          }
        }
      ]
    );
  };

  const handleLogout = async () => { await signOut(auth); };

  // ── Dashboard ──────────────────────────────────────────────
  const renderDashboard = () => {
    const totalBudget = budgets.reduce((s, b) => s + (b.amount || 0), 0);
    const totalSpent  = budgets.reduce((s, b) => s + (b.spent  || 0), 0);
    const remaining   = totalBudget - totalSpent;
    const barangayBudget = budgets.find(b => b.category === 'Barangay');
    const barangayExpenses = expenses.filter(e => e.source === 'barangay');

    const pieData = budgets.length > 0
      ? Object.entries(budgets.reduce((acc, b) => { acc[b.category] = (acc[b.category] || 0) + b.amount; return acc; }, {}))
          .map(([name, population]) => ({ name, population, color: getCategoryColor(name), legendFontColor: '#7F7F7F', legendFontSize: 11 }))
      : [
          { name: 'Eco Trail', population: 60, color: '#4CAF50', legendFontColor: '#7F7F7F', legendFontSize: 11 },
          { name: 'Barangay',  population: 30, color: '#2196F3', legendFontColor: '#7F7F7F', legendFontSize: 11 },
          { name: 'City',      population: 10, color: '#FF9800', legendFontColor: '#7F7F7F', legendFontSize: 11 },
        ];

    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const today = new Date();
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(d.getDate() - (6 - i));
      return { label: days[d.getDay()], date: d.toISOString().split('T')[0], total: 0 };
    });
    barangayExpenses.forEach(e => {
      const day = last7.find(d => d.date === (e.date || '').split('T')[0]);
      if (day) day.total += e.amount || 0;
    });
    const hasLine = last7.some(d => d.total > 0);
    const lineData = {
      labels: last7.map(d => d.label),
      datasets: [{ data: last7.map(d => d.total || 0), color: (o=1) => `rgba(39,174,96,${o})`, strokeWidth: 2 }],
    };

    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.cardGrid}>
          {[
            { label: 'Total Budget',     value: `₱${formatNumber(totalBudget)}`,                                          color: THEME,     icon: '💰' },
            { label: 'Total Expenses',   value: `₱${formatNumber(barangayExpenses.reduce((s,e)=>s+e.amount,0))}`,         color: '#2980b9', icon: '📊' },
            { label: 'Remaining Balance',value: `₱${formatNumber((barangayBudget?.amount||0)-(barangayBudget?.spent||0))}`,color: '#8e44ad', icon: '🏦' },
            { label: 'Transactions',     value: barangayExpenses.length,                                                   color: '#e67e22', icon: '🧾' },
          ].map((c, i) => (
            <View key={i} style={[styles.summaryCard, { borderLeftColor: c.color }]}>
              <Text style={styles.summaryIcon}>{c.icon}</Text>
              <Text style={styles.summaryValue}>{c.value}</Text>
              <Text style={styles.summaryLabel}>{c.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Budget Allocation</Text>
          <PieChart data={pieData} width={SCREEN_WIDTH - 48} height={200}
            chartConfig={{ color: (o=1) => `rgba(0,0,0,${o})` }}
            accessor="population" backgroundColor="transparent" paddingLeft="15" absolute />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Barangay Expenses — Last 7 Days</Text>
          {hasLine ? (
            <LineChart data={lineData} width={SCREEN_WIDTH - 48} height={200}
              chartConfig={{ backgroundColor: '#fff', backgroundGradientFrom: '#fff', backgroundGradientTo: '#fff', decimalPlaces: 0, color: (o=1) => `rgba(39,174,96,${o})`, labelColor: (o=1) => `rgba(0,0,0,${o})` }}
              bezier style={{ borderRadius: 12 }} formatYLabel={v => `₱${formatNumber(parseInt(v))}`} />
          ) : <Text style={styles.emptyText}>No barangay expense data for the last 7 days</Text>}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Barangay Transactions</Text>
          {barangayExpenses.slice(0, 5).map(e => (
            <View key={e.id} style={styles.expenseRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.expenseCat}>{e.category}</Text>
                <Text style={styles.expenseDesc} numberOfLines={1}>{e.description}</Text>
                <Text style={styles.expenseDate}>{e.date}</Text>
              </View>
              <Text style={styles.expenseAmt}>₱{formatNumber(e.amount)}</Text>
            </View>
          ))}
          {barangayExpenses.length === 0 && <Text style={styles.emptyText}>No transactions yet</Text>}
        </View>
      </ScrollView>
    );
  };

  // ── Budgets (view only) ────────────────────────────────────
  const renderBudgets = () => (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.viewOnlyBanner}><Text style={styles.viewOnlyText}>👁 View Only — Barangay oversight mode</Text></View>
      {budgets.map(b => {
        const spent = b.spent || 0;
        const pct   = b.amount > 0 ? (spent / b.amount) * 100 : 0;
        return (
          <View key={b.id} style={styles.budgetCard}>
            <View style={styles.budgetCardHeader}>
              <View style={[styles.catDot, { backgroundColor: getCategoryColor(b.category) }]} />
              <Text style={styles.budgetCat}>{b.category}</Text>
              <Text style={styles.budgetAmt}>₱{formatNumber(b.amount)}</Text>
            </View>
            {b.description ? <Text style={styles.budgetDesc}>{b.description}</Text> : null}
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${Math.min(pct,100)}%`, backgroundColor: pct > 100 ? '#e74c3c' : THEME }]} />
            </View>
            <View style={styles.budgetStats}>
              <Text style={styles.statText}>Spent: ₱{formatNumber(spent)}</Text>
              <Text style={styles.statText}>Remaining: ₱{formatNumber(b.amount - spent)}</Text>
              <Text style={[styles.statText, { color: pct > 100 ? '#e74c3c' : THEME, fontWeight: '700' }]}>{pct.toFixed(1)}%</Text>
            </View>
          </View>
        );
      })}
      {budgets.length === 0 && <Text style={styles.emptyText}>No budgets found</Text>}
    </ScrollView>
  );

  // ── Expenses (with Add button) ─────────────────────────────
  const renderExpenses = () => {
    const barangayExpenses = expenses.filter(e => e.source === 'barangay');
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Expenses</Text>
          <TouchableOpacity style={styles.addButton} onPress={() => setShowAddExpense(true)}>
            <Text style={styles.addButtonText}>+ Add Expense</Text>
          </TouchableOpacity>
        </View>
        <ScrollView showsVerticalScrollIndicator={false}>
          {barangayExpenses.map(e => (
            <View key={e.id} style={styles.budgetCard}>
              <View style={styles.budgetCardHeader}>
                <View style={[styles.catDot, { backgroundColor: getCategoryColor(e.category) }]} />
                <Text style={styles.budgetCat}>{e.category}</Text>
                <Text style={styles.budgetAmt}>₱{formatNumber(e.amount)}</Text>
              </View>
              {e.description ? <Text style={styles.budgetDesc}>{e.description}</Text> : null}
              <Text style={styles.expenseDate}>{e.date}</Text>
              <TouchableOpacity 
                style={styles.deleteBtn} 
                onPress={() => handleDeleteExpense(e.id, e)}>
                <Text style={styles.deleteBtnText}>🗑 Delete</Text>
              </TouchableOpacity>
            </View>
          ))}
          {barangayExpenses.length === 0 && <Text style={styles.emptyText}>No barangay expenses yet</Text>}
        </ScrollView>
      </View>
    );
  };

  // ── Report ─────────────────────────────────────────────────
  const renderReport = () => {
    const totalBudget = budgets.reduce((s, b) => s + (b.amount || 0), 0);
    const totalSpent  = budgets.reduce((s, b) => s + (b.spent  || 0), 0);
    const barangayExpenses = expenses.filter(e => e.source === 'barangay');
    const byCategory  = barangayExpenses.reduce((acc, e) => { acc[e.category] = (acc[e.category] || 0) + e.amount; return acc; }, {});
    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Overall Summary</Text>
          {[
            ['Total Budget Allocated', `₱${formatNumber(totalBudget)}`],
            ['Total Spent',            `₱${formatNumber(totalSpent)}`],
            ['Remaining Budget',       `₱${formatNumber(totalBudget - totalSpent)}`],
            ['Barangay Transactions',  barangayExpenses.length],
          ].map(([label, val], i) => (
            <View key={i} style={styles.reportRow}>
              <Text style={styles.reportLabel}>{label}</Text>
              <Text style={styles.reportValue}>{val}</Text>
            </View>
          ))}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Barangay Expenses by Category</Text>
          {Object.entries(byCategory).map(([cat, amt], i) => (
            <View key={i} style={styles.reportRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <View style={[styles.catDot, { backgroundColor: getCategoryColor(cat) }]} />
                <Text style={styles.reportLabel}>{cat}</Text>
              </View>
              <Text style={styles.reportValue}>₱{formatNumber(amt)}</Text>
            </View>
          ))}
          {Object.keys(byCategory).length === 0 && <Text style={styles.emptyText}>No data</Text>}
        </View>
      </ScrollView>
    );
  };

  const renderSection = () => {
    if (loading) return <ActivityIndicator size="large" color={THEME} style={{ marginTop: 40 }} />;
    switch (section) {
      case 'dashboard': return renderDashboard();
      case 'budgets':   return renderBudgets();
      case 'expenses':  return renderExpenses();
      case 'report':    return renderReport();
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={THEME_DARK} />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Barangay Dashboard</Text>
          <Text style={styles.headerSub}>{user?.email}</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.tabBar}>
        {SECTIONS.map(s => (
          <TouchableOpacity key={s.key} style={[styles.tab, section === s.key && styles.tabActive]} onPress={() => setSection(s.key)}>
            <Text style={styles.tabIcon}>{s.icon}</Text>
            <Text style={[styles.tabLabel, section === s.key && styles.tabLabelActive]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.body}>{renderSection()}</View>

      {/* Add Expense Modal */}
      <Modal visible={showAddExpense} transparent animationType="slide">
        <View style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Add Barangay Expense</Text>
              <Text style={styles.modalNote}>Will deduct from Barangay budget</Text>

              <Text style={styles.inputLabel}>Amount (₱) *</Text>
              <View style={styles.amountRow}>
                <Text style={styles.peso}>₱</Text>
                <TextInput style={styles.amountInput} placeholder="Enter amount" keyboardType="numeric"
                  value={newExpense.amount} onChangeText={t => setNewExpense({...newExpense, amount: t})} />
              </View>

              <Text style={styles.inputLabel}>Date *</Text>
              <TextInput style={styles.input} placeholder="YYYY-MM-DD"
                value={newExpense.date} onChangeText={t => setNewExpense({...newExpense, date: t})} />

              <Text style={styles.inputLabel}>Description *</Text>
              <TextInput style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
                placeholder="Enter description" multiline numberOfLines={3}
                value={newExpense.description} onChangeText={t => setNewExpense({...newExpense, description: t})} />

              <View style={styles.modalButtons}>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ecf0f1' }]}
                  onPress={() => { setShowAddExpense(false); setNewExpense({ amount: '', description: '', date: new Date().toISOString().split('T')[0], receiptImage: null }); }}>
                  <Text style={{ color: '#34495e', fontWeight: 'bold' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: THEME }]} onPress={handleAddExpense}>
                  <Text style={{ color: '#fff', fontWeight: 'bold' }}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:   { flex: 1, backgroundColor: '#f0f4f8' },
  header: { backgroundColor: '#27ae60', paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 4 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  headerSub:   { color: '#d5f5e3', fontSize: 12, marginTop: 2 },
  logoutBtn:   { backgroundColor: '#e74c3c', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  logoutText:  { color: '#fff', fontWeight: '700', fontSize: 13 },
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e0e0e0', elevation: 2 },
  tab:           { flex: 1, alignItems: 'center', paddingVertical: 10 },
  tabActive:     { borderBottomWidth: 3, borderBottomColor: '#27ae60' },
  tabIcon:       { fontSize: 18 },
  tabLabel:      { fontSize: 11, color: '#7f8c8d', marginTop: 2 },
  tabLabelActive:{ color: '#27ae60', fontWeight: '700' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle:  { fontSize: 18, fontWeight: 'bold', color: '#2c3e50' },
  addButton:     { backgroundColor: '#27ae60', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  addButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  viewOnlyBanner: { backgroundColor: '#eafaf1', borderRadius: 8, padding: 10, marginBottom: 12, borderLeftWidth: 4, borderLeftColor: '#27ae60' },
  viewOnlyText: { color: '#27ae60', fontSize: 13, fontWeight: '600' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 14, elevation: 2 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#2c3e50', marginBottom: 12 },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  summaryCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, width: '47%', borderLeftWidth: 4, elevation: 2 },
  summaryIcon:  { fontSize: 22, marginBottom: 6 },
  summaryValue: { fontSize: 16, fontWeight: 'bold', color: '#2c3e50' },
  summaryLabel: { fontSize: 11, color: '#7f8c8d', marginTop: 2 },
  expenseRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  expenseCat:  { fontSize: 14, fontWeight: '600', color: '#2c3e50' },
  expenseDesc: { fontSize: 12, color: '#7f8c8d', marginTop: 2 },
  expenseDate: { fontSize: 11, color: '#bdc3c7', marginTop: 2 },
  expenseAmt:  { fontSize: 15, fontWeight: 'bold', color: '#27ae60' },
  budgetCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, elevation: 2 },
  budgetCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  catDot:      { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  budgetCat:   { flex: 1, fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  budgetAmt:   { fontSize: 15, fontWeight: 'bold', color: '#2c3e50' },
  budgetDesc:  { fontSize: 12, color: '#7f8c8d', marginBottom: 8 },
  progressBar: { height: 8, backgroundColor: '#ecf0f1', borderRadius: 4, overflow: 'hidden', marginBottom: 6 },
  progressFill:{ height: '100%', borderRadius: 4 },
  budgetStats: { flexDirection: 'row', justifyContent: 'space-between' },
  statText:    { fontSize: 12, color: '#7f8c8d' },
  reportRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  reportLabel: { fontSize: 13, color: '#2c3e50', flex: 1 },
  reportValue: { fontSize: 13, fontWeight: '700', color: '#27ae60' },
  emptyText: { color: '#bdc3c7', textAlign: 'center', marginVertical: 20, fontSize: 13 },
  modalContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 20 },
  modalContent: { backgroundColor: '#fff', borderRadius: 12, padding: 20, width: '90%', maxWidth: 400 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50', marginBottom: 4, textAlign: 'center' },
  modalNote: { fontSize: 12, color: '#27ae60', textAlign: 'center', marginBottom: 16 },
  inputLabel: { fontSize: 14, color: '#34495e', marginBottom: 5, fontWeight: '600' },
  input: { backgroundColor: '#f8f9fa', borderRadius: 8, padding: 12, marginBottom: 15, borderWidth: 1, borderColor: '#e1e1e1', fontSize: 16 },
  amountRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f9fa', borderRadius: 8, marginBottom: 15, borderWidth: 1, borderColor: '#e1e1e1' },
  peso: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', paddingLeft: 12, paddingRight: 5 },
  amountInput: { flex: 1, padding: 12, fontSize: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f0f0f0', marginRight: 8 },
  chipActive: { backgroundColor: '#27ae60' },
  chipText: { color: '#34495e', fontSize: 13 },
  chipTextActive: { color: '#fff' },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, gap: 10 },
  modalBtn: { flex: 1, padding: 14, borderRadius: 8, alignItems: 'center' },
  uploadButton: { backgroundColor: '#ecf0f1', padding: 14, borderRadius: 8, alignItems: 'center', marginBottom: 15, borderWidth: 1, borderColor: '#bdc3c7' },
  uploadButtonText: { color: '#2c3e50', fontSize: 14, fontWeight: '600' },
  previewContainer: { marginBottom: 15, alignItems: 'center' },
  imagePreview: { width: '100%', height: 200, borderRadius: 8, marginBottom: 10 },
  removeImageButton: { backgroundColor: '#e74c3c', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 6 },
  removeImageText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  deleteBtn: { backgroundColor: '#e74c3c', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, alignSelf: 'flex-start', marginTop: 8 },
  deleteBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
});
