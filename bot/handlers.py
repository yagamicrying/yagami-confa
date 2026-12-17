from datetime import date, datetime
from calendar import monthrange

from aiogram import Router, F
from aiogram.filters import CommandStart, Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message, CallbackQuery

from config import is_admin
from keyboards import main_menu, choices, order_actions
import database as db

router = Router()

class OrderForm(StatesGroup):
    client = State()
    phone = State()
    category = State()
    description = State()
    address = State()
    amount = State()

class ExpenseForm(StatesGroup):
    category = State()
    amount = State()
    note = State()

def money(value):
    return f"{value:,.2f}".replace(",", " ").rstrip("0").rstrip(".")

def dt(value):
    return value.strftime("%d.%m.%Y") if hasattr(value, "strftime") else str(value or "—")

async def allowed(message):
    if not is_admin(message.from_user.id):
        await message.answer("Нет доступа.")
        return False
    return True

@router.message(CommandStart())
async def start(message: Message, state: FSMContext):
    await state.clear()
    if not await allowed(message): return
    await message.answer(
        f"Привет, {message.from_user.first_name}!\n\n"
        "Это CONFA — учёт заказов и расходов. Выбери действие в меню.",
        reply_markup=main_menu()
    )

@router.message(Command("cancel"))
async def cancel(message: Message, state: FSMContext):
    await state.clear()
    await message.answer("Действие отменено.", reply_markup=main_menu())

@router.message(F.text == "📦 Новый заказ")
async def new_order(message: Message, state: FSMContext):
    if not await allowed(message): return
    await state.clear()
    await state.set_state(OrderForm.client)
    await message.answer("Введите имя клиента:")

@router.message(OrderForm.client)
async def order_client(message: Message, state: FSMContext):
    await state.update_data(client=message.text.strip())
    await state.set_state(OrderForm.phone)
    await message.answer("Введите номер телефона клиента:")

@router.message(OrderForm.phone)
async def order_phone(message: Message, state: FSMContext):
    await state.update_data(phone=message.text.strip())
    await state.set_state(OrderForm.category)
    await message.answer("Выберите категорию:", reply_markup=choices([
        ("Услуга", "Услуга"), ("Монтаж", "Монтаж"), ("Ремонт", "Ремонт"),
        ("Другое", "Другое")], "category"))

@router.callback_query(F.data.startswith("category:"))
async def order_category(call: CallbackQuery, state: FSMContext):
    await state.update_data(category=call.data.split(":", 1)[1])
    await state.set_state(OrderForm.description)
    await call.message.edit_text("Опишите заказ (что нужно сделать):")
    await call.answer()

@router.message(OrderForm.description)
async def order_description(message: Message, state: FSMContext):
    await state.update_data(description=message.text.strip())
    await state.set_state(OrderForm.address)
    await message.answer("Адрес или место выполнения (можно написать «—»):")

@router.message(OrderForm.address)
async def order_address(message: Message, state: FSMContext):
    await state.update_data(address=message.text.strip())
    await state.set_state(OrderForm.amount)
    await message.answer("Стоимость заказа в рублях (числом):")

@router.message(OrderForm.amount)
async def order_amount(message: Message, state: FSMContext):
    try:
        amount = float(message.text.replace(" ", "").replace(",", "."))
        if amount < 0: raise ValueError
    except ValueError:
        await message.answer("Нужно ввести неотрицательное число. Попробуйте ещё раз:")
        return
    data = await state.get_data()
    data.update(amount=amount, created_date=date.today().isoformat())
    order_id = db.create_order(message.from_user.id, data)
    await state.clear()
    await message.answer(f"Заказ #{order_id[:8]} создан.\nКлиент: {data['client']}\nСумма: {money(amount)} ₽",
                         reply_markup=main_menu())

@router.message(F.text == "📋 Активные")
async def active_orders(message: Message):
    await show_orders(message, "active")

@router.message(F.text == "✅ Закрытые")
async def closed_orders(message: Message):
    await show_orders(message, "closed")

async def show_orders(message, status):
    if not await allowed(message): return
    rows = db.list_orders(message.from_user.id, status)
    if not rows:
        await message.answer("Заказов пока нет.", reply_markup=main_menu())
        return
    for order in rows[:30]:
        label = f"#{order['id'][:8]} · {order.get('client','Без имени')} · {money(float(order.get('amount',0)))} ₽"
        await message.answer(label, reply_markup=choices([(label, order["id"])], "view"))

@router.callback_query(F.data.startswith("view:"))
async def view_order(call: CallbackQuery):
    order = db.get_order(call.from_user.id, call.data.split(":",1)[1])
    if not order:
        await call.answer("Заказ не найден.", show_alert=True); return
    text = (f"<b>Заказ #{order['id'][:8]}</b>\n"
            f"Статус: {'Закрыт' if order.get('status') == 'closed' else 'Активен'}\n"
            f"Клиент: {order.get('client','—')}\nТелефон: {order.get('phone','—')}\n"
            f"Категория: {order.get('category','—')}\nОписание: {order.get('description','—')}\n"
            f"Адрес: {order.get('address','—')}\nСтоимость: {money(float(order.get('amount',0)))} ₽\n"
            f"Создан: {dt(order.get('created_at'))}")
    await call.message.answer(text, reply_markup=order_actions(order["id"], order.get("status")))
    await call.answer()

@router.callback_query(F.data.startswith("close:"))
async def close_order(call: CallbackQuery):
    oid = call.data.split(":",1)[1]
    if db.close_order(call.from_user.id, oid):
        await call.message.edit_reply_markup(reply_markup=order_actions(oid, "closed"))
        await call.answer("Заказ закрыт.")
    else:
        await call.answer("Заказ не найден.", show_alert=True)

@router.callback_query(F.data.startswith("orders:"))
async def back_orders(call: CallbackQuery):
    status = call.data.split(":",1)[1]
    rows = db.list_orders(call.from_user.id, status)
    await call.message.answer("Список пуст." if not rows else f"Найдено заказов: {len(rows)}")
    for order in rows[:30]:
        label = f"#{order['id'][:8]} · {order.get('client','Без имени')} · {money(float(order.get('amount',0)))} ₽"
        await call.message.answer(label, reply_markup=choices([(label, order["id"])], "view"))
    await call.answer()

@router.message(F.text == "💸 Расходы")
async def new_expense(message: Message, state: FSMContext):
    if not await allowed(message): return
    await state.clear()
    await state.set_state(ExpenseForm.category)
    await message.answer("Категория расхода:", reply_markup=choices([
        ("Транспорт", "Транспорт"), ("Топливо", "Топливо"),
        ("Расходники", "Расходники"), ("Другое", "Другое")], "expensecat"))

@router.callback_query(F.data.startswith("expensecat:"))
async def expense_category(call: CallbackQuery, state: FSMContext):
    await state.update_data(category=call.data.split(":",1)[1])
    await state.set_state(ExpenseForm.amount)
    await call.message.edit_text("Сумма расхода в рублях:")
    await call.answer()

@router.message(ExpenseForm.amount)
async def expense_amount(message: Message, state: FSMContext):
    try:
        amount = float(message.text.replace(" ", "").replace(",", "."))
        if amount <= 0: raise ValueError
    except ValueError:
        await message.answer("Введите сумму числом больше нуля:")
        return
    await state.update_data(amount=amount)
    await state.set_state(ExpenseForm.note)
    await message.answer("Комментарий к расходу (или «—»):")

@router.message(ExpenseForm.note)
async def expense_note(message: Message, state: FSMContext):
    data = await state.get_data()
    data.update(note=message.text.strip(), date=date.today().isoformat())
    db.add_expense(message.from_user.id, data)
    await state.clear()
    await message.answer(f"Расход записан: {money(data['amount'])} ₽", reply_markup=main_menu())

@router.message(F.text == "📊 Статистика")
async def statistics(message: Message):
    if not await allowed(message): return
    today = date.today()
    month_start = today.replace(day=1).isoformat()
    orders = db.list_orders(message.from_user.id, "closed")
    active = db.list_orders(message.from_user.id, "active")
    expenses = db.list_expenses(message.from_user.id)
    revenue = sum(float(o.get("amount",0)) for o in orders
                  if (o.get("closed_at").date().isoformat() if hasattr(o.get("closed_at"), "date") else o.get("created_date","")) >= month_start)
    costs = sum(float(e.get("amount",0)) for e in expenses if e.get("date","") >= month_start)
    await message.answer(
        f"<b>Статистика за {today.strftime('%m.%Y')}</b>\n"
        f"Выполнено заказов всего: {len(orders)}\nАктивных заказов: {len(active)}\n"
        f"Выручка за месяц: {money(revenue)} ₽\nРасходы за месяц: {money(costs)} ₽\n"
        f"Разница: {money(revenue-costs)} ₽",
        reply_markup=main_menu()
    )
