import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, SafeAreaView,
  ScrollView, Dimensions, TextInput, Alert, Share, Image
} from 'react-native';
import { signOut } from 'firebase/auth';
import { auth, db, storage } from '../../firebase';
import { doc, getDoc, setDoc, collection, addDoc, query, where, getDocs, orderBy, updateDoc, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { LineChart, PieChart } from 'react-native-chart-kit';
import * as ImagePicker from 'expo-image-picker';

const HomeScreen = ({ navigation }) => {
  const [userData, setUserData] = useState(null);
  const [selectedSection, setSelectedSection] = useState('dashboard');
  const [budgets, setBudgets] = useState([]);
  const [showAddBudget, setShowAddBudget] = useState(false);
  const [newBudget, setNewBudget] = useState({ category: '', amount: '', description: '', receiptImage: null });
  const [expenses, setExpenses] = useState([]);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [newExpense, setNewExpense] = useState({ amount: '', description: '', date: new Date().toISOString().split('T')[0], receiptImage: null });
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [reportData, setReportData] = useState(null);

  const categories = ['Eco Trail', 'Barangay', 'City', 'Food', 'Transport', 'Utilities', 'Entertainment', 'Other'];

  const formatNumber = (num) => num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  const getCategoryColor = (category) => {
    const colors = {
      'Eco Trail': '#4CAF50', 'Barangay': '#2196F3', 'City': '#FF9800',
      'Food': '#FF5722', 'Transport': '#9C27B0', 'Utilities': '#00BCD4',
      'Entertainment': '#E91E63', 'Other': '#607D8B'
    };
    return colors[category] || '#999';
  };

  useEffect(() => {
    (async () => {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') Alert.alert('Permission needed', 'Please grant camera roll permissions.');
    })();
  }, []);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) {
        fetchUserData();
        fetchBudgets();
        fetchExpenses();
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (selectedSection === 'report') generateReport();
  }, [selectedSection, selectedMonth, selectedYear]);

  const pickImage = async (type) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true, aspect: [4, 3], quality: 0.8,
      });
      if (!result.canceled) {
        if (type === 'budget') setNewBudget({ ...newBudget, receiptImage: result.assets[0].uri });
        else setNewExpense({ ...newExpense, receiptImage: result.assets[0].uri });
      }
    } catch (error) { Alert.alert('Error', 'Failed to pick image'); }
  };

  const uploadImage = async (uri, userId, type) => {
    if (!uri) return null;
    const response = await fetch(uri);
    const blob = await response.blob();
    const storageRef = ref(storage, `receipts/${userId}/${type}_${userId}_${Date.now()}.jpg`);
    await uploadBytes(storageRef, blob);
    return await getDownloadURL(storageRef);
  };

  const fetchUserData = async () => {
    try {
      const user = auth.currentUser;
      if (user) {
        const docRef = doc(db, 'users', user.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setUserData(docSnap.data());
        } else {
          const data = { email: user.email, createdAt: new Date().toISOString(), monthlyBudget: 0, currency: 'PHP', totalExpenses: 0 };
          await setDoc(docRef, data);
          setUserData(data);
        }
      }
    } catch (error) { console.error('Error fetching user data:', error); }
  };

  const fetchBudgets = async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const q = query(collection(db, 'budgets'), where('userId', '==', user.uid));
      const snap = await getDocs(q);
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setBudgets(list);
    } catch (error) { console.error('Error fetching budgets:', error); }
  };

  const fetchExpenses = async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const q = query(collection(db, 'expenses'), where('source', '==', 'admin'));
      const snap = await getDocs(q);
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => new Date(b.date) - new Date(a.date));
      setExpenses(list);
    } catch (error) { console.error('Error fetching expenses:', error); }
  };

  const handleAddBudget = async () => {
    if (!newBudget.amount || !newBudget.description) {
      Alert.alert('Error', 'Please fill in Amount and Description');
      return;
    }
    const totalAmount = parseInt(newBudget.amount) || 0;
    if (totalAmount <= 0) { Alert.alert('Error', 'Amount must be greater than 0'); return; }

    const distributions = [
      { category: 'Eco Trail', pct: 0.60 },
      { category: 'Barangay',  pct: 0.30 },
      { category: 'City',      pct: 0.10 },
    ];

    try {
      const user = auth.currentUser;
      if (!user) { Alert.alert('Error', 'You are not logged in!'); return; }
      let receiptUrl = null;
      if (newBudget.receiptImage) receiptUrl = await uploadImage(newBudget.receiptImage, user.uid, 'budget');

      const now = new Date();
      const newEntries = [];

      for (const dist of distributions) {
        const amount = Math.round(totalAmount * dist.pct);
        const budgetData = {
          userId: user.uid,
          category: dist.category,
          amount,
          description: newBudget.description,
          receiptUrl,
          spent: 0,
          createdAt: now.toISOString(),
          month: now.getMonth() + 1,
          year: now.getFullYear(),
          totalBudget: totalAmount,
        };
        const docRef = await addDoc(collection(db, 'budgets'), budgetData);
        newEntries.push({ id: docRef.id, ...budgetData });
      }

      setBudgets([...newEntries, ...budgets]);
      setShowAddBudget(false);
      setNewBudget({ category: '', amount: '', description: '', receiptImage: null });
      Alert.alert('Success',
        `₱${formatNumber(totalAmount)} distributed:\n` +
        `• Eco Trail: ₱${formatNumber(Math.round(totalAmount * 0.60))}\n` +
        `• Barangay: ₱${formatNumber(Math.round(totalAmount * 0.30))}\n` +
        `• City: ₱${formatNumber(Math.round(totalAmount * 0.10))}`
      );
    } catch (error) {
      Alert.alert('Error', error.message);
    }
  };

  const handleDeleteBudget = async (budgetId) => {
    try {
      console.log('Deleting budget:', budgetId);
      await deleteDoc(doc(db, 'budgets', budgetId));
      setBudgets(prev => prev.filter(b => b.id !== budgetId));
      Alert.alert('Success', 'Budget deleted successfully');
    } catch (error) {
      console.error('Delete budget error:', error.code, error.message);
      Alert.alert('Error', `Failed to delete: ${error.message}`);
    }
  };

  const handleAddExpense = async () => {
    if (!newExpense.amount || !newExpense.description) {
      Alert.alert('Error', 'Please fill in all required fields');
      return;
    }
    const amountInteger = parseInt(newExpense.amount) || 0;
    try {
      const user = auth.currentUser;
      let receiptUrl = null;
      if (newExpense.receiptImage) receiptUrl = await uploadImage(newExpense.receiptImage, user.uid, 'expense');
      const expenseData = {
        userId: user.uid, category: 'Eco Trail', amount: amountInteger,
        description: newExpense.description, receiptUrl, date: newExpense.date,
        source: 'admin',
        createdAt: new Date().toISOString()
      };
      const docRef = await addDoc(collection(db, 'expenses'), expenseData);
      // Admin expenses always deduct from Eco Trail budget
      const ecoTrailBudget = budgets.find(b => b.category === 'Eco Trail');
      if (ecoTrailBudget) {
        await updateDoc(doc(db, 'budgets', ecoTrailBudget.id), { spent: (ecoTrailBudget.spent || 0) + amountInteger });
      }
      setExpenses([{ id: docRef.id, ...expenseData }, ...expenses]);
      setShowAddExpense(false);
      setNewExpense({ amount: '', description: '', date: new Date().toISOString().split('T')[0], receiptImage: null });
      fetchBudgets();
      Alert.alert('Success', `Expense of ₱${formatNumber(amountInteger)} added and deducted from Eco Trail budget`);
    } catch (error) { Alert.alert('Error', 'Failed to add expense'); }
  };

  const handleDeleteExpense = async (expenseId, expenseData) => {
    try {
      console.log('Deleting expense:', expenseId);
      await deleteDoc(doc(db, 'expenses', expenseId));
      // Admin expenses always deduct from Eco Trail
      const ecoTrailBudget = budgets.find(b => b.category === 'Eco Trail');
      if (ecoTrailBudget) {
        await updateDoc(doc(db, 'budgets', ecoTrailBudget.id), { spent: Math.max(0, (ecoTrailBudget.spent || 0) - expenseData.amount) });
      }
      setExpenses(prev => prev.filter(e => e.id !== expenseId));
      fetchBudgets();
      Alert.alert('Success', 'Expense deleted successfully');
    } catch (error) {
      console.error('Delete expense error:', error.code, error.message);
      Alert.alert('Error', `Failed to delete: ${error.message}`);
    }
  };

  const generateReport = async () => {
    try {
      const monthExpenses = expenses.filter(e => {
        const date = new Date(e.date);
        return date.getMonth() + 1 === selectedMonth && date.getFullYear() === selectedYear;
      });
      const categoryTotals = {};
      monthExpenses.forEach(e => { categoryTotals[e.category] = (categoryTotals[e.category] || 0) + e.amount; });
      const monthBudgets = budgets.filter(b => b.month === selectedMonth && b.year === selectedYear);
      const totalBudget = monthBudgets.reduce((s, b) => s + b.amount, 0);
      const totalExpenses = monthExpenses.reduce((s, e) => s + e.amount, 0);
      setReportData({ totalBudget, totalExpenses, remainingBudget: totalBudget - totalExpenses, categoryTotals, monthBudgets, monthExpenses, count: monthExpenses.length });
    } catch (error) { console.error('Error generating report:', error); }
  };

  const exportReport = async () => {
    if (!reportData) return;
    const report = `FINANCIAL REPORT\nMonth: ${selectedMonth}/${selectedYear}\n\nTotal Budget: ₱${formatNumber(reportData.totalBudget)}\nTotal Expenses: ₱${formatNumber(reportData.totalExpenses)}\nRemaining: ₱${formatNumber(reportData.remainingBudget)}\nTransactions: ${reportData.count}`;
    try { await Share.share({ message: report, title: `Financial Report ${selectedMonth}/${selectedYear}` }); }
    catch (error) { console.error('Error sharing report:', error); }
  };

  const handleLogout = async () => {
    try { await signOut(auth); } catch (error) { console.error('Logout error:', error); }
  };

  const MenuItem = ({ icon, title, isSelected, onPress }) => (
    <TouchableOpacity style={[styles.menuItem, isSelected && styles.selectedMenuItem]} onPress={onPress}>
      <Text style={[styles.menuIcon, isSelected && styles.selectedMenuText]}>{icon}</Text>
      <Text style={[styles.menuItemText, isSelected && styles.selectedMenuText]}>{title}</Text>
    </TouchableOpacity>
  );

  const renderDashboard = () => {
    const pieData = budgets.length > 0
      ? budgets.map(b => ({ name: b.category, population: b.amount, color: getCategoryColor(b.category), legendFontColor: '#7F7F7F', legendFontSize: 12 }))
      : [
          { name: 'Eco Trail', population: 60, color: '#4CAF50', legendFontColor: '#7F7F7F', legendFontSize: 12 },
          { name: 'Barangay',  population: 30, color: '#2196F3', legendFontColor: '#7F7F7F', legendFontSize: 12 },
          { name: 'City',      population: 10, color: '#FF9800', legendFontColor: '#7F7F7F', legendFontSize: 12 },
        ];

    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const today = new Date();
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(d.getDate() - (6 - i));
      return { day: days[d.getDay()], date: d.toISOString().split('T')[0], total: 0 };
    });
    expenses.forEach(e => {
      const day = last7.find(d => d.date === (e.date || '').split('T')[0]);
      if (day) day.total += e.amount;
    });
    const hasChartData = last7.some(d => d.total > 0);
    const lineData = {
      labels: last7.map(d => d.day),
      datasets: [{ data: last7.map(d => d.total || 0), color: (o=1) => `rgba(41,128,185,${o})`, strokeWidth: 2 }]
    };

    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Budget Allocation</Text>
          <View style={styles.allocationContainer}>
            {[['#4CAF50','Eco Trail: 60%'],['#2196F3','Barangay: 30%'],['#FF9800','City: 10%']].map(([color, label]) => (
              <View key={label} style={styles.allocationItem}>
                <View style={[styles.colorDot, { backgroundColor: color }]} />
                <Text style={styles.allocationText}>{label}</Text>
              </View>
            ))}
          </View>
          <PieChart data={pieData} width={Dimensions.get('window').width - 60} height={200}
            chartConfig={{ color: (o=1) => `rgba(0,0,0,${o})`, backgroundColor: '#fff', backgroundGradientFrom: '#fff', backgroundGradientTo: '#fff' }}
            accessor="population" backgroundColor="transparent" paddingLeft="15" absolute />
          {budgets.length > 0 && (
            <View style={styles.actualBudgetsContainer}>
              <Text style={styles.sectionSubtitle}>Your Actual Budgets</Text>
              {budgets.map((b, i) => {
                const pct = b.amount > 0 ? ((b.spent || 0) / b.amount * 100).toFixed(1) : 0;
                return (
                  <View key={i} style={styles.budgetRow}>
                    <View style={styles.budgetRowLeft}>
                      <View style={[styles.colorDot, { backgroundColor: getCategoryColor(b.category) }]} />
                      <Text style={styles.budgetName}>{b.category}</Text>
                    </View>
                    <Text style={styles.budgetRowAmount}>₱{formatNumber(b.amount)} ({pct}% used)</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Expenses Overview</Text>
          {expenses.length > 0 ? (
            <>
              {hasChartData ? (
                <LineChart data={lineData} width={Dimensions.get('window').width - 60} height={220}
                  chartConfig={{ backgroundColor: '#fff', backgroundGradientFrom: '#fff', backgroundGradientTo: '#fff', decimalPlaces: 0, color: (o=1) => `rgba(41,128,185,${o})`, labelColor: (o=1) => `rgba(0,0,0,${o})` }}
                  bezier style={styles.chart} formatYLabel={v => `₱${formatNumber(parseInt(v))}`} />
              ) : (
                <View style={styles.noChartDataContainer}><Text style={styles.noChartDataText}>No expense data for the last 7 days</Text></View>
              )}
              <Text style={styles.sectionSubtitle}>Recent Expenses</Text>
              {expenses.slice(0, 5).map(e => (
                <View key={e.id} style={styles.expenseItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.expenseCategory}>{e.category}</Text>
                    <Text style={styles.expenseDate}>{new Date(e.date).toLocaleDateString()}</Text>
                    <Text style={styles.expenseDescription} numberOfLines={1}>{e.description}</Text>
                  </View>
                  <Text style={styles.expenseAmount}>₱{formatNumber(e.amount)}</Text>
                </View>
              ))}
              {expenses.length > 5 && (
                <TouchableOpacity style={styles.viewAllButton} onPress={() => setSelectedSection('expenses')}>
                  <Text style={styles.viewAllButtonText}>View All Expenses</Text>
                </TouchableOpacity>
              )}
            </>
          ) : (
            <View style={styles.emptyContainer}><Text style={styles.emptyText}>No expenses yet. Add an expense to get started!</Text></View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Quick Summary</Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Total Budgets</Text><Text style={styles.summaryValue}>{budgets.length}</Text></View>
            <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Total Expenses</Text><Text style={styles.summaryValue}>{expenses.length}</Text></View>
          </View>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Budget Amount</Text><Text style={styles.summaryValue}>₱{formatNumber(budgets.reduce((s,b)=>s+b.amount,0))}</Text></View>
            <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Spent Amount</Text><Text style={styles.summaryValue}>₱{formatNumber(expenses.reduce((s,e)=>s+e.amount,0))}</Text></View>
          </View>
        </View>
      </ScrollView>
    );
  };

  const renderBudget = () => (
    <View style={styles.sectionContainer}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Budget Management</Text>
        <TouchableOpacity style={styles.addButton} onPress={() => setShowAddBudget(true)}>
          <Text style={styles.addButtonText}>+ Add Budget</Text>
        </TouchableOpacity>
      </View>
      <ScrollView>
        {budgets.map(budget => {
          const spent = budget.spent || 0;
          const percentage = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
          return (
            <View key={budget.id} style={styles.budgetCard}>
              <View style={styles.budgetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.budgetCategory}>{budget.category}</Text>
                  {budget.description && <Text style={styles.budgetDescription} numberOfLines={2}>{budget.description}</Text>}
                </View>
                <Text style={styles.budgetAmount}>₱{formatNumber(budget.amount)}</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${Math.min(percentage,100)}%`, backgroundColor: percentage > 100 ? '#e74c3c' : '#3498db' }]} />
              </View>
              <View style={styles.budgetStats}>
                <Text style={styles.budgetStatText}>Spent: ₱{formatNumber(spent)}</Text>
                <Text style={styles.budgetStatText}>Remaining: ₱{formatNumber(budget.amount - spent)}</Text>
              </View>
              <View style={styles.cardFooter}>
                <Text style={[styles.budgetPercentage, { color: percentage > 100 ? '#e74c3c' : '#27ae60' }]}>{percentage.toFixed(1)}% used</Text>
                <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteBudget(budget.id)}>
                  <Text style={styles.deleteBtnText}>🗑 Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
        {budgets.length === 0 && <Text style={styles.emptyText}>No budgets yet. Add one to get started!</Text>}
      </ScrollView>

      <Modal visible={showAddBudget} transparent animationType="slide">
        <View style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalScrollContent}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Add New Budget</Text>
              <Text style={styles.distributionInfo}>
                Budget will be auto-distributed:{'\n'}
                60% → Eco Trail | 30% → Barangay | 10% → City
              </Text>
              <Text style={styles.inputLabel}>Total Amount (₱) *</Text>
              <View style={styles.amountInputContainer}>
                <Text style={styles.pesoSymbol}>₱</Text>
                <TextInput style={styles.amountInput} placeholder="Enter total amount" keyboardType="numeric" value={newBudget.amount} onChangeText={t => setNewBudget({...newBudget, amount: t})} />
              </View>
              <Text style={styles.inputLabel}>Description *</Text>
              <TextInput style={[styles.input, styles.textArea]} placeholder="Enter description" multiline numberOfLines={3} value={newBudget.description} onChangeText={t => setNewBudget({...newBudget, description: t})} />
              <TouchableOpacity style={styles.uploadButton} onPress={() => pickImage('budget')}>
                <Text style={styles.uploadButtonText}>{newBudget.receiptImage ? '✓ Receipt Selected' : '📎 Upload Receipt'}</Text>
              </TouchableOpacity>
              {newBudget.receiptImage && (
                <View style={styles.previewContainer}>
                  <Image source={{ uri: newBudget.receiptImage }} style={styles.imagePreview} />
                  <TouchableOpacity style={styles.removeImageButton} onPress={() => setNewBudget({...newBudget, receiptImage: null})}>
                    <Text style={styles.removeImageText}>✕ Remove</Text>
                  </TouchableOpacity>
                </View>
              )}
              <View style={styles.modalButtons}>
                <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => { setShowAddBudget(false); setNewBudget({ category: '', amount: '', description: '', receiptImage: null }); }}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={handleAddBudget}>
                  <Text style={styles.saveButtonText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );

  const renderExpenses = () => (
    <View style={styles.sectionContainer}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Expense Management</Text>
        <TouchableOpacity style={styles.addButton} onPress={() => setShowAddExpense(true)}>
          <Text style={styles.addButtonText}>+ Add Expense</Text>
        </TouchableOpacity>
      </View>
      <ScrollView>
        {expenses.map(expense => (
          <View key={expense.id} style={styles.expenseCard}>
            <View style={styles.expenseCardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.expenseCategory}>{expense.category}</Text>
                <Text style={styles.expenseDate}>{expense.date}</Text>
                {expense.description && <Text style={styles.expenseDescription} numberOfLines={2}>{expense.description}</Text>}
              </View>
              <View style={styles.expenseRightColumn}>
                <Text style={styles.expenseAmount}>₱{formatNumber(expense.amount)}</Text>
                <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteExpense(expense.id, expense)}>
                  <Text style={styles.deleteBtnText}>🗑 Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ))}
        {expenses.length === 0 && <Text style={styles.emptyText}>No expenses yet.</Text>}
      </ScrollView>

      <Modal visible={showAddExpense} transparent animationType="slide">
        <View style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalScrollContent}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Add New Expense</Text>
              <Text style={styles.inputLabel}>Amount (₱) *</Text>
              <View style={styles.amountInputContainer}>
                <Text style={styles.pesoSymbol}>₱</Text>
                <TextInput style={styles.amountInput} placeholder="Enter amount" keyboardType="numeric" value={newExpense.amount} onChangeText={t => setNewExpense({...newExpense, amount: t})} />
              </View>
              <Text style={styles.inputLabel}>Date *</Text>
              <TextInput style={styles.input} placeholder="YYYY-MM-DD" value={newExpense.date} onChangeText={t => setNewExpense({...newExpense, date: t})} />
              <Text style={styles.inputLabel}>Description *</Text>
              <TextInput style={[styles.input, styles.textArea]} placeholder="Enter description" multiline numberOfLines={3} value={newExpense.description} onChangeText={t => setNewExpense({...newExpense, description: t})} />
              <TouchableOpacity style={styles.uploadButton} onPress={() => pickImage('expense')}>
                <Text style={styles.uploadButtonText}>{newExpense.receiptImage ? '✓ Receipt Selected' : '📎 Upload Receipt'}</Text>
              </TouchableOpacity>
              {newExpense.receiptImage && (
                <View style={styles.previewContainer}>
                  <Image source={{ uri: newExpense.receiptImage }} style={styles.imagePreview} />
                  <TouchableOpacity style={styles.removeImageButton} onPress={() => setNewExpense({...newExpense, receiptImage: null})}>
                    <Text style={styles.removeImageText}>✕ Remove</Text>
                  </TouchableOpacity>
                </View>
              )}
              <View style={styles.modalButtons}>
                <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => { setShowAddExpense(false); setNewExpense({ amount: '', description: '', date: new Date().toISOString().split('T')[0], receiptImage: null }); }}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={handleAddExpense}>
                  <Text style={styles.saveButtonText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );

  const renderReport = () => (
    <View style={styles.sectionContainer}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Financial Report</Text>
        {reportData && (
          <TouchableOpacity style={styles.exportButton} onPress={exportReport}>
            <Text style={styles.exportButtonText}>Export</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.dateSelector}>
        <TouchableOpacity style={styles.dateArrow} onPress={() => { if (selectedMonth === 1) { setSelectedMonth(12); setSelectedYear(selectedYear - 1); } else setSelectedMonth(selectedMonth - 1); }}>
          <Text style={styles.dateArrowText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.dateText}>{selectedMonth}/{selectedYear}</Text>
        <TouchableOpacity style={styles.dateArrow} onPress={() => { if (selectedMonth === 12) { setSelectedMonth(1); setSelectedYear(selectedYear + 1); } else setSelectedMonth(selectedMonth + 1); }}>
          <Text style={styles.dateArrowText}>→</Text>
        </TouchableOpacity>
      </View>
      {reportData ? (
        <ScrollView>
          <View style={styles.reportCard}>
            <Text style={styles.reportCardTitle}>Monthly Summary</Text>
            <View style={styles.reportRow}><Text>Total Budget</Text><Text style={styles.reportAmount}>₱{formatNumber(reportData.totalBudget)}</Text></View>
            <View style={styles.reportRow}><Text>Total Expenses</Text><Text style={styles.reportAmount}>₱{formatNumber(reportData.totalExpenses)}</Text></View>
            <View style={[styles.reportRow, styles.totalRow]}>
              <Text style={styles.totalText}>Remaining</Text>
              <Text style={[styles.reportAmount, { color: reportData.remainingBudget >= 0 ? '#27ae60' : '#e74c3c' }]}>₱{formatNumber(reportData.remainingBudget)}</Text>
            </View>
            <Text style={styles.transactionCount}>{reportData.count} transactions this month</Text>
          </View>
          <View style={styles.reportCard}>
            <Text style={styles.reportCardTitle}>Expenses by Category</Text>
            {Object.entries(reportData.categoryTotals).map(([category, amount]) => (
              <View key={category} style={styles.categoryRow}>
                <View style={styles.categoryInfo}>
                  <View style={[styles.colorDot, { backgroundColor: getCategoryColor(category) }]} />
                  <Text>{category}</Text>
                </View>
                <Text style={styles.categoryAmount}>₱{formatNumber(amount)}</Text>
              </View>
            ))}
          </View>
          <View style={styles.reportCard}>
            <Text style={styles.reportCardTitle}>Budget Performance</Text>
            {reportData.monthBudgets.map(budget => {
              const spent = reportData.categoryTotals[budget.category] || 0;
              const percentage = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
              return (
                <View key={budget.id} style={styles.budgetPerformance}>
                  <View style={styles.budgetPerformanceHeader}>
                    <Text style={styles.budgetPerfCategory}>{budget.category}</Text>
                    <Text style={styles.budgetPerfAmount}>₱{formatNumber(spent)} / ₱{formatNumber(budget.amount)}</Text>
                  </View>
                  <View style={styles.progressBar}>
                    <View style={[styles.progressFill, { width: `${Math.min(percentage,100)}%`, backgroundColor: percentage > 100 ? '#e74c3c' : '#3498db' }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.emptyState}><Text style={styles.emptyStateText}>No data available for this month</Text></View>
      )}
    </View>
  );

  const renderProfile = () => (
    <ScrollView style={styles.sectionContainer}>
      <View style={styles.profileHeader}>
        <View style={styles.profileImageContainer}><Text style={styles.profileImageText}>👤</Text></View>
        <Text style={styles.profileName}>{userData?.email?.split('@')[0] || 'User'}</Text>
        <Text style={styles.profileEmail}>{auth.currentUser?.email}</Text>
      </View>
      <View style={styles.profileCard}>
        <Text style={styles.profileCardTitle}>Account Information</Text>
        <View style={styles.profileInfoRow}><Text style={styles.profileInfoLabel}>Member Since</Text><Text style={styles.profileInfoValue}>{userData?.createdAt ? new Date(userData.createdAt).toLocaleDateString() : 'N/A'}</Text></View>
        <View style={styles.profileInfoRow}><Text style={styles.profileInfoLabel}>Total Budgets</Text><Text style={styles.profileInfoValue}>{budgets.length}</Text></View>
        <View style={styles.profileInfoRow}><Text style={styles.profileInfoLabel}>Total Expenses</Text><Text style={styles.profileInfoValue}>{expenses.length}</Text></View>
        <View style={styles.profileInfoRow}><Text style={styles.profileInfoLabel}>Currency</Text><Text style={styles.profileInfoValue}>{userData?.currency || 'PHP'}</Text></View>
      </View>
      <View style={styles.statsCard}>
        <Text style={styles.statsCardTitle}>Quick Stats</Text>
        <View style={styles.statItem}><Text style={styles.statLabel}>Total Budget Amount</Text><Text style={styles.statValue}>₱{formatNumber(budgets.reduce((s,b)=>s+b.amount,0))}</Text></View>
        <View style={styles.statItem}><Text style={styles.statLabel}>Total Spent</Text><Text style={styles.statValue}>₱{formatNumber(expenses.reduce((s,e)=>s+e.amount,0))}</Text></View>
        <View style={styles.statItem}><Text style={styles.statLabel}>Average Expense</Text><Text style={styles.statValue}>₱{expenses.length > 0 ? formatNumber(Math.round(expenses.reduce((s,e)=>s+e.amount,0)/expenses.length)) : 0}</Text></View>
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Financial Oversight</Text>
        <TouchableOpacity onPress={() => setSelectedSection('profile')} style={styles.profileButton}>
          <Text style={styles.profileButtonText}>👤</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.mainContainer}>
        <View style={styles.sidebar}>
          <View style={styles.sidebarHeader}><Text style={styles.sidebarHeaderText}>Menu</Text></View>
          <ScrollView style={styles.sidebarItems}>
            <MenuItem icon="📊" title="Dashboard" isSelected={selectedSection === 'dashboard'} onPress={() => setSelectedSection('dashboard')} />
            <MenuItem icon="💰" title="Budget"    isSelected={selectedSection === 'budget'}    onPress={() => setSelectedSection('budget')} />
            <MenuItem icon="💸" title="Expenses"  isSelected={selectedSection === 'expenses'}  onPress={() => setSelectedSection('expenses')} />
            <MenuItem icon="📈" title="Report"    isSelected={selectedSection === 'report'}    onPress={() => setSelectedSection('report')} />
            <MenuItem icon="🚪" title="Logout"    isSelected={false}                           onPress={handleLogout} />
          </ScrollView>
        </View>
        <View style={styles.content}>
          {selectedSection === 'dashboard' && renderDashboard()}
          {selectedSection === 'budget'    && renderBudget()}
          {selectedSection === 'expenses'  && renderExpenses()}
          {selectedSection === 'report'    && renderReport()}
          {selectedSection === 'profile'   && renderProfile()}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 15, backgroundColor: '#2c3e50', elevation: 4 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  profileButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  profileButtonText: { fontSize: 20, color: '#fff' },
  mainContainer: { flex: 1, flexDirection: 'row' },
  sidebar: { width: 250, backgroundColor: '#fff', elevation: 5, shadowColor: '#000', shadowOffset: { width: 2, height: 0 }, shadowOpacity: 0.3, shadowRadius: 5, zIndex: 20 },
  sidebarHeader: { padding: 20, backgroundColor: '#2c3e50' },
  sidebarHeaderText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  sidebarItems: { flex: 1 },
  menuItem: { flexDirection: 'row', alignItems: 'center', padding: 15, borderBottomWidth: 1, borderBottomColor: '#ecf0f1' },
  selectedMenuItem: { backgroundColor: '#e8f4fd', borderLeftWidth: 4, borderLeftColor: '#3498db' },
  menuIcon: { fontSize: 24, marginRight: 15, width: 30 },
  menuItemText: { fontSize: 16, color: '#34495e' },
  selectedMenuText: { color: '#3498db', fontWeight: '600' },
  content: { flex: 1 },
  card: { backgroundColor: '#fff', borderRadius: 10, padding: 20, margin: 15, marginBottom: 5, elevation: 3 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginBottom: 15 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  deleteBtn: { backgroundColor: '#e74c3c', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 5 },
  deleteBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  allocationContainer: { marginBottom: 15 },
  allocationItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  colorDot: { width: 12, height: 12, borderRadius: 6, marginRight: 8 },
  allocationText: { fontSize: 14, color: '#34495e' },
  chart: { marginVertical: 8, borderRadius: 16 },
  sectionSubtitle: { fontSize: 16, fontWeight: '600', color: '#2c3e50', marginTop: 15, marginBottom: 10 },
  expenseItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#ecf0f1' },
  expenseCategory: { fontSize: 14, fontWeight: '500', color: '#34495e' },
  expenseDate: { fontSize: 12, color: '#7f8c8d', marginTop: 2 },
  expenseAmount: { fontSize: 14, fontWeight: '600', color: '#e74c3c' },
  sectionContainer: { flex: 1, padding: 15 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50' },
  addButton: { backgroundColor: '#27ae60', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 5 },
  addButtonText: { color: '#fff', fontWeight: 'bold' },
  budgetCard: { backgroundColor: '#fff', padding: 15, borderRadius: 10, marginBottom: 15, elevation: 2 },
  budgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  budgetCategory: { fontSize: 16, fontWeight: 'bold', color: '#2c3e50' },
  budgetAmount: { fontSize: 16, fontWeight: 'bold', color: '#27ae60' },
  budgetDescription: { fontSize: 14, color: '#7f8c8d', marginTop: 4 },
  budgetStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  budgetStatText: { fontSize: 12, color: '#7f8c8d' },
  budgetPercentage: { fontSize: 12 },
  expenseCard: { backgroundColor: '#fff', padding: 15, borderRadius: 10, marginBottom: 10, elevation: 2 },
  expenseCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  expenseDescription: { fontSize: 12, color: '#7f8c8d', marginTop: 4 },
  expenseRightColumn: { alignItems: 'flex-end', gap: 6 },
  modalContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalScrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 20 },
  modalContent: { backgroundColor: '#fff', borderRadius: 10, padding: 20, width: '90%', maxWidth: 400 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50', marginBottom: 20, textAlign: 'center' },
  distributionInfo: { backgroundColor: '#eafaf1', borderRadius: 8, padding: 10, marginBottom: 16, fontSize: 13, color: '#27ae60', textAlign: 'center', borderLeftWidth: 4, borderLeftColor: '#27ae60' },
  inputLabel: { fontSize: 14, color: '#34495e', marginBottom: 5, fontWeight: '600' },
  input: { backgroundColor: '#f8f9fa', borderRadius: 8, padding: 12, marginBottom: 15, borderWidth: 1, borderColor: '#e1e1e1', fontSize: 16 },
  textArea: { height: 80, textAlignVertical: 'top' },
  categoryScroll: { flexDirection: 'row', marginBottom: 15 },
  categoryChip: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f0f0f0', marginRight: 10 },
  selectedCategoryChip: { backgroundColor: '#3498db' },
  categoryChipText: { color: '#34495e' },
  selectedCategoryChipText: { color: '#fff' },
  amountInputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f9fa', borderRadius: 8, marginBottom: 15, borderWidth: 1, borderColor: '#e1e1e1' },
  pesoSymbol: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', paddingLeft: 12, paddingRight: 5 },
  amountInput: { flex: 1, padding: 12, fontSize: 16 },
  uploadButton: { backgroundColor: '#3498db', padding: 15, borderRadius: 8, alignItems: 'center', marginBottom: 15 },
  uploadButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  previewContainer: { alignItems: 'center', marginBottom: 15 },
  imagePreview: { width: 200, height: 150, borderRadius: 8, marginBottom: 10 },
  removeImageButton: { backgroundColor: '#e74c3c', padding: 8, borderRadius: 5 },
  removeImageText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  modalButton: { flex: 1, padding: 15, borderRadius: 8, alignItems: 'center', marginHorizontal: 5 },
  cancelButton: { backgroundColor: '#ecf0f1' },
  saveButton: { backgroundColor: '#27ae60' },
  cancelButtonText: { color: '#34495e', fontWeight: 'bold' },
  saveButtonText: { color: '#fff', fontWeight: 'bold' },
  progressBar: { height: 10, backgroundColor: '#ecf0f1', borderRadius: 5, marginVertical: 5 },
  progressFill: { height: '100%', borderRadius: 5 },
  dateSelector: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  dateArrow: { padding: 10 },
  dateArrowText: { fontSize: 24, color: '#3498db' },
  dateText: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginHorizontal: 20 },
  exportButton: { backgroundColor: '#3498db', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 5 },
  exportButtonText: { color: '#fff', fontWeight: 'bold' },
  reportCard: { backgroundColor: '#fff', borderRadius: 10, padding: 20, marginBottom: 15, elevation: 3 },
  reportCardTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginBottom: 15 },
  reportRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  reportAmount: { fontSize: 14, fontWeight: '600', color: '#2c3e50' },
  totalRow: { borderTopWidth: 1, borderTopColor: '#ecf0f1', marginTop: 8, paddingTop: 12 },
  totalText: { fontSize: 16, fontWeight: 'bold', color: '#2c3e50' },
  transactionCount: { fontSize: 14, color: '#7f8c8d', marginTop: 10, textAlign: 'center' },
  categoryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#ecf0f1' },
  categoryInfo: { flexDirection: 'row', alignItems: 'center' },
  categoryAmount: { fontSize: 14, fontWeight: '500', color: '#2c3e50' },
  budgetPerformance: { marginBottom: 15 },
  budgetPerformanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  budgetPerfCategory: { fontSize: 14, fontWeight: '500', color: '#34495e' },
  budgetPerfAmount: { fontSize: 12, color: '#7f8c8d' },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyStateText: { fontSize: 16, color: '#7f8c8d', textAlign: 'center' },
  emptyText: { fontSize: 14, color: '#7f8c8d', fontStyle: 'italic', textAlign: 'center', padding: 20 },
  emptyContainer: { padding: 20, alignItems: 'center', justifyContent: 'center', minHeight: 100 },
  noChartDataContainer: { height: 220, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8f9fa', borderRadius: 16, marginBottom: 15 },
  noChartDataText: { color: '#7f8c8d', fontSize: 14, fontStyle: 'italic' },
  viewAllButton: { marginTop: 15, alignItems: 'center', padding: 10 },
  viewAllButtonText: { color: '#3498db', fontSize: 14, fontWeight: '600' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 15 },
  summaryItem: { alignItems: 'center', flex: 1 },
  summaryLabel: { fontSize: 12, color: '#7f8c8d', marginBottom: 5 },
  summaryValue: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50' },
  actualBudgetsContainer: { marginTop: 20, paddingTop: 15, borderTopWidth: 1, borderTopColor: '#ecf0f1' },
  budgetRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  budgetRowLeft: { flexDirection: 'row', alignItems: 'center' },
  budgetName: { fontSize: 14, color: '#34495e' },
  budgetRowAmount: { fontSize: 12, color: '#7f8c8d' },
  profileHeader: { alignItems: 'center', marginBottom: 20 },
  profileImageContainer: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#3498db', justifyContent: 'center', alignItems: 'center', marginBottom: 15 },
  profileImageText: { fontSize: 40, color: '#fff' },
  profileName: { fontSize: 24, fontWeight: 'bold', color: '#2c3e50', marginBottom: 5 },
  profileEmail: { fontSize: 16, color: '#7f8c8d' },
  profileCard: { backgroundColor: '#fff', borderRadius: 10, padding: 20, marginBottom: 15, elevation: 3 },
  profileCardTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginBottom: 15 },
  profileInfoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#ecf0f1' },
  profileInfoLabel: { fontSize: 14, color: '#7f8c8d' },
  profileInfoValue: { fontSize: 16, fontWeight: '500', color: '#2c3e50' },
  statsCard: { backgroundColor: '#fff', borderRadius: 10, padding: 20, marginBottom: 15, elevation: 3 },
  statsCardTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginBottom: 15 },
  statItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  statLabel: { fontSize: 14, color: '#7f8c8d' },
  statValue: { fontSize: 16, fontWeight: 'bold', color: '#27ae60' },
});

export default HomeScreen;
