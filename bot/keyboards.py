from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, ReplyKeyboardMarkup, KeyboardButton

def main_menu():
    return ReplyKeyboardMarkup(
        keyboard=[
            [KeyboardButton(text="📦 Новый заказ"), KeyboardButton(text="📋 Активные")],
            [KeyboardButton(text="✅ Закрытые"), KeyboardButton(text="📊 Статистика")],
            [KeyboardButton(text="💸 Расходы")],
        ],
        resize_keyboard=True,
    )

def choices(items, prefix):
    rows = [[InlineKeyboardButton(text=label, callback_data=f"{prefix}:{value}")]
            for label, value in items]
    return InlineKeyboardMarkup(inline_keyboard=rows)

def order_actions(order_id, status):
    buttons = []
    if status != "closed":
        buttons.append([InlineKeyboardButton(text="✅ Закрыть заказ", callback_data=f"close:{order_id}")])
    buttons.append([InlineKeyboardButton(text="⬅️ К заказам", callback_data="orders:active" if status != "closed" else "orders:closed")])
    return InlineKeyboardMarkup(inline_keyboard=buttons)
