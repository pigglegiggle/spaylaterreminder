// จัดการข้อมูล Shopee Spaylater
class SpaylaterManager {
    constructor() {
        this.items = this.loadItems();
        this.initializeApp();
    }

    // โหลดข้อมูลจาก LocalStorage
    loadItems() {
        const saved = localStorage.getItem('spaylaterItems');
        return saved ? JSON.parse(saved) : [];
    }

    // บันทึกข้อมูลลง LocalStorage
    saveItems() {
        localStorage.setItem('spaylaterItems', JSON.stringify(this.items));
    }

    // เพิ่มรายการใหม่
    addItem(name, amount, installments, dueDay, interestRate, reminderDays) {
        const item = {
            id: Date.now().toString(),
            name,
            totalAmount: parseFloat(amount),
            installments: parseInt(installments), // 0 = จ่ายเต็ม, 2-5 = ผ่อน
            dueDay: parseInt(dueDay), // วันที่ของเดือน (1-31)
            interestRate: parseFloat(interestRate),
            reminderDays: parseInt(reminderDays),
            createdAt: new Date().toISOString(),
            payments: {} // เก็บสถานะการจ่ายแต่ละงวด {installmentId: {paid: true, paidAt: "..."}}
        };
        
        this.items.push(item);
        this.saveItems();
        this.scheduleNotifications(item);
        return item;
    }

    // ลบรายการ
    deleteItem(id) {
        this.items = this.items.filter(item => item.id !== id);
        this.saveItems();
    }

    // ทำเครื่องหมายว่าจ่ายแล้วสำหรับงวดนั้น
    markInstallmentAsPaid(itemId, installmentId) {
        const item = this.items.find(i => i.id === itemId);
        if (item) {
            if (!item.payments) item.payments = {};
            item.payments[installmentId] = {
                paid: true,
                paidAt: new Date().toISOString()
            };
            this.saveItems();
        }
    }

    // คำนวณงวดผ่อนทั้งหมดของรายการ
    calculateInstallments(item) {
        const installments = [];
        const numInstallments = item.installments === 0 ? 1 : item.installments;
        
        // คำนวณดอกเบี้ย
        const totalWithInterest = item.totalAmount * (1 + item.interestRate / 100);
        const amountPerInstallment = totalWithInterest / numInstallments;
        
        // หาวันครบกำหนดงวดแรก (เดือนหน้า)
        const today = new Date();
        const firstDueDate = new Date(today.getFullYear(), today.getMonth() + 1, item.dueDay);
        
        // สร้างงวดแต่ละครั้ง
        for (let i = 0; i < numInstallments; i++) {
            const dueDate = new Date(firstDueDate);
            dueDate.setMonth(dueDate.getMonth() + i);
            
            // ปรับวันที่ถ้าเกินจำนวนวันในเดือน
            if (dueDate.getDate() !== item.dueDay) {
                dueDate.setDate(0); // ไปวันสุดท้ายของเดือนก่อน
            }
            
            const installmentId = `${item.id}-${i}`;
            const paymentInfo = item.payments ? item.payments[installmentId] : null;
            
            installments.push({
                id: installmentId,
                number: i + 1,
                amount: amountPerInstallment,
                dueDate: dueDate.toISOString(),
                paid: paymentInfo ? paymentInfo.paid : false,
                paidAt: paymentInfo ? paymentInfo.paidAt : null
            });
        }
        
        return installments;
    }

    // คำนวณวันที่เหลือ
    getDaysLeft(dueDate) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const due = new Date(dueDate);
        due.setHours(0, 0, 0, 0);
        const diffTime = due - today;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return diffDays;
    }

    // คำนวณยอดรวมที่ต้องจ่ายเดือนนี้
    getThisMonthTotal() {
        const today = new Date();
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();
        
        let total = 0;
        
        this.items.forEach(item => {
            const installments = this.calculateInstallments(item);
            installments.forEach(inst => {
                const dueDate = new Date(inst.dueDate);
                if (dueDate.getMonth() === currentMonth && 
                    dueDate.getFullYear() === currentYear && 
                    !inst.paid) {
                    total += inst.amount;
                }
            });
        });
        
        return total;
    }

    // จัดการการแจ้งเตือนทั้งหมด
    scheduleNotifications(item) {
        if (!('Notification' in window)) return;
        
        const installments = this.calculateInstallments(item);
        installments.forEach(inst => {
            if (!inst.paid) {
                const daysLeft = this.getDaysLeft(inst.dueDate);
                if (daysLeft <= item.reminderDays && daysLeft >= 0) {
                    this.showNotification(item, inst, daysLeft);
                }
            }
        });
    }

    // แสดงการแจ้งเตือน
    showNotification(item, installment, daysLeft) {
        if (Notification.permission !== 'granted') {
            console.log('Notification permission not granted');
            return;
        }

        let title, body;
        const installmentText = item.installments === 0 
            ? '' 
            : ` (งวดที่ ${installment.number}/${item.installments})`;
        
        if (daysLeft === 0) {
            title = '⚠️ ครบกำหนดชำระวันนี้!';
            body = `${item.name}${installmentText} - ฿${installment.amount.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
        } else if (daysLeft === 1) {
            title = '⏰ พรุ่งนี้ครบกำหนดชำระ';
            body = `${item.name}${installmentText} - ฿${installment.amount.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
        } else {
            title = `🔔 อีก ${daysLeft} วันครบกำหนด`;
            body = `${item.name}${installmentText} - ฿${installment.amount.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
        }

        try {
            const notification = new Notification(title, {
                body,
                icon: '/icon.svg',
                tag: installment.id,
                requireInteraction: daysLeft <= 1
            });
            
            notification.onclick = function() {
                window.focus();
                this.close();
            };
            
            console.log('Notification sent:', title);
        } catch (error) {
            console.error('Error sending notification:', error);
        }
    }

    // ตรวจสอบและแจ้งเตือนทุกรายการ
    checkAllNotifications() {
        if (Notification.permission !== 'granted') return;

        this.items.forEach(item => {
            this.scheduleNotifications(item);
        });
    }

    // ทดสอบการแจ้งเตือน
    testNotification() {
        console.log('Testing notification...');
        
        if (!('Notification' in window)) {
            alert('เบราว์เซอร์ของคุณไม่รองรับการแจ้งเตือน');
            console.error('Notification API not supported');
            return;
        }

        console.log('Notification permission:', Notification.permission);

        if (Notification.permission !== 'granted') {
            alert('กรุณาเปิดการแจ้งเตือนก่อน\nPermission: ' + Notification.permission);
            return;
        }

        try {
            const notification = new Notification('🔔 ทดสอบการแจ้งเตือน', {
                body: 'ระบบแจ้งเตือนทำงานปกติ! คุณจะได้รับการแจ้งเตือนเมื่อใกล้ถึงวันครบกำหนด',
                icon: '/icon.svg',
                requireInteraction: false,
                tag: 'test-notification'
            });
            
            notification.onclick = function() {
                console.log('Notification clicked');
                window.focus();
                this.close();
            };
            
            notification.onerror = function(e) {
                console.error('Notification error:', e);
            };
            
            console.log('Notification created successfully');
            this.showToast('ส่งการแจ้งเตือนแล้ว! ตรวจสอบที่ระบบของคุณ');
        } catch (error) {
            console.error('Error creating notification:', error);
            alert('เกิดข้อผิดพลาด: ' + error.message);
        }
    }

    // เริ่มต้นแอพ
    initializeApp() {
        this.renderItems();
        this.updateSummary();
        this.setupEventListeners();
        this.checkNotificationPermission();
        
        // ตรวจสอบการแจ้งเตือนทุก 1 ชั่วโมง
        setInterval(() => this.checkAllNotifications(), 60 * 60 * 1000);
    }

    // ตั้งค่า Event Listeners
    setupEventListeners() {
        // ฟอร์มเพิ่มรายการ
        document.getElementById('addForm').addEventListener('submit', (e) => {
            e.preventDefault();
            
            const name = document.getElementById('itemName').value;
            const amount = document.getElementById('amount').value;
            const installments = document.getElementById('installments').value;
            const dueDay = document.getElementById('dueDay').value;
            const interestRate = document.getElementById('interestRate').value;
            const reminderDays = document.getElementById('reminderDays').value;
            
            this.addItem(name, amount, installments, dueDay, interestRate, reminderDays);
            this.renderItems();
            this.updateSummary();
            
            // ล้างฟอร์ม
            e.target.reset();
            
            // แสดงข้อความสำเร็จ
            this.showToast('เพิ่มรายการเรียบร้อยแล้ว ✓');
        });

        // ปุ่มเปิดการแจ้งเตือน
        const notificationBtn = document.getElementById('enableNotifications');
        if (notificationBtn) {
            notificationBtn.addEventListener('click', () => {
                this.requestNotificationPermission();
            });
        }

        // ปุ่มทดสอบการแจ้งเตือน
        const testBtn = document.getElementById('testNotification');
        if (testBtn) {
            testBtn.addEventListener('click', () => {
                console.log('Test notification button clicked');
                this.testNotification();
            });
            console.log('Test button event listener attached');
        } else {
            console.error('Test notification button not found');
        }
    }

    // แสดงรายการทั้งหมด (จัดกลุ่มตามเดือน)
    renderItems() {
        const monthsList = document.getElementById('monthsList');
        const monthTemplate = document.getElementById('monthTemplate');
        const monthItemTemplate = document.getElementById('monthItemTemplate');
        
        // ลบรายการเก่า
        monthsList.innerHTML = '';
        
        // ถ้าไม่มีรายการ
        if (this.items.length === 0) {
            monthsList.innerHTML = `
                <div class="empty-state">
                    <p>ยังไม่มีรายการ</p>
                    <p class="empty-hint">เพิ่มรายการแรกของคุณด้านบน</p>
                </div>
            `;
            return;
        }

        // รวมงวดทั้งหมดและจัดกลุ่มตามเดือน
        const monthsMap = new Map();
        
        this.items.forEach(item => {
            const installments = this.calculateInstallments(item);
            
            installments.forEach(inst => {
                const dueDate = new Date(inst.dueDate);
                const monthKey = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, '0')}`;
                const monthName = dueDate.toLocaleDateString('th-TH', { 
                    year: 'numeric', 
                    month: 'long' 
                });
                
                if (!monthsMap.has(monthKey)) {
                    monthsMap.set(monthKey, {
                        key: monthKey,
                        name: monthName,
                        date: dueDate,
                        items: []
                    });
                }
                
                monthsMap.get(monthKey).items.push({
                    item: item,
                    installment: inst
                });
            });
        });
        
        // เรียงเดือนตามลำดับเวลา
        const sortedMonths = Array.from(monthsMap.values()).sort((a, b) => a.date - b.date);
        
        // แสดงแต่ละเดือน
        sortedMonths.forEach(month => {
            const monthElement = monthTemplate.content.cloneNode(true);
            const monthCard = monthElement.querySelector('.month-card');
            
            monthCard.dataset.monthKey = month.key;
            
            // ชื่อเดือน
            monthElement.querySelector('.month-name').textContent = month.name;
            
            // คำนวณยอดรวมในเดือน
            const totalAmount = month.items.reduce((sum, {installment}) => {
                return installment.paid ? sum : sum + installment.amount;
            }, 0);
            
            const paidCount = month.items.filter(({installment}) => installment.paid).length;
            const totalCount = month.items.length;
            
            monthElement.querySelector('.month-total').textContent = 
                `฿${totalAmount.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
            monthElement.querySelector('.month-count').textContent = 
                `${totalCount - paidCount}/${totalCount} รายการ`;
            
            // ถ้าจ่ายครบแล้ว
            if (paidCount === totalCount) {
                monthCard.classList.add('month-completed');
            }
            
            // ตรวจสอบความเร่งด่วน
            const hasUrgent = month.items.some(({installment}) => {
                if (installment.paid) return false;
                const daysLeft = this.getDaysLeft(installment.dueDate);
                return daysLeft <= 1;
            });
            
            const hasWarning = month.items.some(({installment, item}) => {
                if (installment.paid) return false;
                const daysLeft = this.getDaysLeft(installment.dueDate);
                return daysLeft <= item.reminderDays && daysLeft > 1;
            });
            
            if (hasUrgent) {
                monthCard.classList.add('month-urgent');
            } else if (hasWarning) {
                monthCard.classList.add('month-warning');
            }
            
            // Toggle เปิด/ปิด
            const monthHeader = monthElement.querySelector('.month-header');
            const monthItemsDiv = monthElement.querySelector('.month-items');
            const monthToggle = monthElement.querySelector('.month-toggle');
            
            monthHeader.addEventListener('click', () => {
                const isExpanded = monthItemsDiv.style.display !== 'none';
                monthItemsDiv.style.display = isExpanded ? 'none' : 'block';
                monthToggle.textContent = isExpanded ? '▼' : '▲';
                monthCard.classList.toggle('expanded', !isExpanded);
            });
            
            // เพิ่มรายการในเดือน
            month.items.forEach(({item, installment}) => {
                const itemElement = monthItemTemplate.content.cloneNode(true);
                const itemDiv = itemElement.querySelector('.month-item');
                
                itemDiv.dataset.itemId = item.id;
                itemDiv.dataset.installmentId = installment.id;
                
                // ถ้าจ่ายแล้ว
                if (installment.paid) {
                    itemDiv.classList.add('paid');
                }
                
                // ชื่อสินค้า
                itemElement.querySelector('.month-item-name').textContent = item.name;
                
                // งวดที่
                const installmentText = item.installments === 0 
                    ? 'ชำระเต็มจำนวน' 
                    : `งวดที่ ${installment.number}/${item.installments}`;
                itemElement.querySelector('.month-item-installment').textContent = installmentText;
                
                // สถานะ
                const statusElement = itemElement.querySelector('.month-item-status');
                if (installment.paid) {
                    statusElement.textContent = '✓ จ่ายแล้ว';
                    statusElement.classList.add('paid');
                } else {
                    statusElement.textContent = 'รอชำระ';
                }
                
                // จำนวนเงิน
                itemElement.querySelector('.month-item-amount').textContent = 
                    `฿${installment.amount.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
                
                // วันครบกำหนด
                const dueDate = new Date(installment.dueDate);
                itemElement.querySelector('.due-date').textContent = 
                    dueDate.toLocaleDateString('th-TH', { 
                        day: 'numeric',
                        month: 'short'
                    });
                
                // วันที่เหลือ
                const daysLeft = this.getDaysLeft(installment.dueDate);
                const daysLeftElement = itemElement.querySelector('.days-left');
                
                if (installment.paid) {
                    daysLeftElement.textContent = '✓';
                    daysLeftElement.className = 'days-left';
                    daysLeftElement.style.background = '#4caf50';
                } else if (daysLeft < 0) {
                    daysLeftElement.textContent = `เลย ${Math.abs(daysLeft)} วัน`;
                    daysLeftElement.classList.add('urgent');
                    itemDiv.classList.add('urgent');
                } else if (daysLeft === 0) {
                    daysLeftElement.textContent = 'วันนี้!';
                    daysLeftElement.classList.add('urgent');
                    itemDiv.classList.add('urgent');
                } else if (daysLeft === 1) {
                    daysLeftElement.textContent = 'พรุ่งนี้';
                    daysLeftElement.classList.add('urgent');
                    itemDiv.classList.add('urgent');
                } else if (daysLeft <= item.reminderDays) {
                    daysLeftElement.textContent = `อีก ${daysLeft} วัน`;
                    daysLeftElement.classList.add('warning');
                    itemDiv.classList.add('warning');
                } else {
                    daysLeftElement.textContent = `อีก ${daysLeft} วัน`;
                }
                
                // ปุ่มจ่ายแล้ว
                const paidBtn = itemElement.querySelector('.btn-paid');
                if (installment.paid) {
                    paidBtn.style.display = 'none';
                } else {
                    paidBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.markInstallmentAsPaid(item.id, installment.id);
                        this.renderItems();
                        this.updateSummary();
                        this.showToast('ทำเครื่องหมายจ่ายแล้ว ✓');
                    });
                }
                
                // ปุ่มลบรายการ
                const deleteBtn = itemElement.querySelector('.btn-delete-item');
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (confirm(`ต้องการลบรายการ "${item.name}" ทั้งหมด?`)) {
                        this.deleteItem(item.id);
                        this.renderItems();
                        this.updateSummary();
                        this.showToast('ลบรายการแล้ว');
                    }
                });
                
                monthItemsDiv.appendChild(itemElement);
            });
            
            monthsList.appendChild(monthElement);
        });
    }

    // อัพเดทข้อมูลสรุป
    updateSummary() {
        const thisMonthTotal = this.getThisMonthTotal();
        document.getElementById('totalAmount').textContent = 
            `฿${thisMonthTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})}`;
    }

    // ตรวจสอบสิทธิ์การแจ้งเตือน
    checkNotificationPermission() {
        if (!('Notification' in window)) {
            console.log('Notification API not available');
            return;
        }
        
        console.log('Current notification permission:', Notification.permission);
        
        const notificationBtn = document.getElementById('enableNotifications');
        const testBtn = document.getElementById('testNotification');
        
        if (Notification.permission === 'default') {
            notificationBtn.style.display = 'block';
            notificationBtn.textContent = '🔔 เปิดการแจ้งเตือน';
        } else if (Notification.permission === 'granted') {
            notificationBtn.style.display = 'none';
            if (testBtn) {
                testBtn.style.display = 'block';
            }
            this.checkAllNotifications();
        } else if (Notification.permission === 'denied') {
            notificationBtn.style.display = 'block';
            notificationBtn.textContent = '⚠️ การแจ้งเตือนถูกปิด';
            notificationBtn.disabled = true;
            notificationBtn.style.opacity = '0.6';
            notificationBtn.style.cursor = 'not-allowed';
        }
    }

    // ขอสิทธิ์การแจ้งเตือน
    async requestNotificationPermission() {
        console.log('Requesting notification permission...');
        
        if (!('Notification' in window)) {
            alert('เบราว์เซอร์ของคุณไม่รองรับการแจ้งเตือน');
            console.error('Notification API not supported');
            return;
        }

        try {
            const permission = await Notification.requestPermission();
            console.log('Permission result:', permission);
            
            if (permission === 'granted') {
                this.showToast('เปิดการแจ้งเตือนเรียบร้อยแล้ว 🔔');
                document.getElementById('enableNotifications').style.display = 'none';
                
                // ทดสอบส่งการแจ้งเตือนทันที
                setTimeout(() => {
                    this.testNotification();
                }, 500);
                
                this.checkAllNotifications();
            } else if (permission === 'denied') {
                alert('คุณปฏิเสธการแจ้งเตือน\nกรุณาเปิดการแจ้งเตือนในการตั้งค่าเบราว์เซอร์');
            }
        } catch (error) {
            console.error('Error requesting permission:', error);
            alert('เกิดข้อผิดพลาดในการขอสิทธิ์: ' + error.message);
        }
    }

    // แสดงข้อความชั่วคราว
    showToast(message) {
        // สร้าง toast element
        const toast = document.createElement('div');
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            bottom: 2rem;
            left: 50%;
            transform: translateX(-50%);
            background: #333;
            color: white;
            padding: 1rem 1.5rem;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 1000;
            animation: slideUp 0.3s ease-out;
        `;
        
        document.body.appendChild(toast);
        
        // ลบหลังจาก 3 วินาที
        setTimeout(() => {
            toast.style.animation = 'slideUp 0.3s ease-out reverse';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }
}

// เริ่มต้นแอพเมื่อโหลดหน้าเสร็จ
document.addEventListener('DOMContentLoaded', () => {
    window.app = new SpaylaterManager();
});

// เพิ่ม CSS animation สำหรับ toast
const style = document.createElement('style');
style.textContent = `
    @keyframes slideUp {
        from {
            opacity: 0;
            transform: translateX(-50%) translateY(20px);
        }
        to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
    }
`;
document.head.appendChild(style);
